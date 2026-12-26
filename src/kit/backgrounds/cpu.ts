import type { FieldClearElement, FieldClearRects, FieldClearZone, FieldScene, GlyphFieldOptions } from '../../field';
import { resolveDeterministicTime } from '../../field/field-model';
import type { BackgroundContext, BackgroundRun } from '../background';
import { boxIn, fieldSupported, isDark, prefersReduced, resolveColor, styleKeeper, type PaintFrame } from '../core';
import { kitCharset, withCharset } from '../core-live';
import { sceneTones } from './cpu-scenes';

/**
 * The backgrounds without a GPU. Where the browser has no hardware graphics (a virtual machine, a remote desktop, hardware
 * acceleration turned off) the GPU field cannot draw, and a background used to leave the page plain. This draws the same
 * scene or simulation as characters on a 2D canvas instead, a dozen times a second, so those visitors see the background
 * move too. It keeps the clear zone, the theme's ink, reduced motion and the off-screen pause, and answers the pointer with a
 * soft light and a click with a ring; it leaves out the named hovers (trail, fluid), bloom and the other finishing passes,
 * which are what the GPU is for.
 */

/** A tone picture the preset paints itself (a simulation, the fluid), as a kit surface does: white is dense. */
export interface CpuSource {
  resolution(w: number, h: number): [number, number];
  /** Returns true while more frames are needed. */
  paint(frame: PaintFrame): boolean;
}

export interface CpuFieldConfig {
  context: BackgroundContext;
  /** The preset's look for the ground, the settings' own `look` already on top. */
  look: (dark: boolean) => GlyphFieldOptions;
  /** The ink for the ground, or undefined for `graphite`. */
  graphite: { light: string; dark: string } | (() => { light: string; dark: string });
  /** The preset's own tone picture; without one the look's `scene` is drawn. */
  source?: CpuSource;
}

export interface CpuField extends BackgroundRun {
  /** Draws again, for a source that had settled. */
  kick(): void;
  still(): boolean;
}

/** True when a background should draw on the CPU: no hardware WebGL2, a DOM, no poster standing in, and not turned off. */
export function wantsCpuField(context: BackgroundContext): boolean {
  const s = context.settings();
  const allowSoftware = s.allowSoftware !== undefined
    ? s.allowSoftware
    : (s.time !== undefined || s.frame !== undefined ? true : undefined);
  if (typeof document === 'undefined' || fieldSupported(allowSoftware !== undefined ? { allowSoftware } : undefined)) return false;
  return s.cpuFallback && !context.kit.current.poster;
}

// Scenes drift slowly, so a dozen frames a second reads as motion; a simulation steps at most a twentieth of a second at a
// time, so it is drawn twenty times a second to keep its own pace.
const SCENE_FPS = 12, SOURCE_FPS = 20, MAX_CELLS = 9000, LEVELS = 12, DOT_STEPS = 8;
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / Math.max(b - a, 1e-6), 0, 1); return t * t * (3 - 2 * t); };
// The same pick for a cell on every frame, so scattered letters hold their place.
const cellHash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

type Order = 'tone' | 'scatter' | 'text' | 'dot';
interface Atlas { key: string; canvas: HTMLCanvasElement; order: Order; glyphs: number; cw: number; ch: number }

export function mountCpuField(config: CpuFieldConfig): CpuField | null {
  if (typeof document === 'undefined') return null;
  const { context, source } = config, { host } = context;
  const canvas = document.createElement('canvas');
  let pen: CanvasRenderingContext2D | null = null;
  try { pen = canvas.getContext('2d'); } catch { pen = null; }
  if (!pen) return null;
  const ctx = pen;
  const styles = styleKeeper();
  if (getComputedStyle(host).position === 'static') styles.set(host, 'position', 'relative');
  styles.set(host, 'isolation', 'isolate');
  canvas.dataset.asciiKit = '';
  canvas.dataset.asciiCpu = '';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit;z-index:-1';
  host.appendChild(canvas);

  // The preset's own tone picture is painted here and read back; it is small (a few hundred pixels a side at most).
  const sourceCanvas = source ? document.createElement('canvas') : null;
  const sourcePen = sourceCanvas?.getContext('2d', { willReadFrequently: true }) ?? null;
  if (source && !sourcePen) { canvas.remove(); styles.restore(); return null; }

  let dark = isDark(host), ink = '#888888';
  const readInk = () => {
    const graphite = typeof config.graphite === 'function' ? config.graphite() : config.graphite;
    ink = resolveColor(context.ink(dark), host, dark ? graphite.dark : graphite.light) ?? '#888888';
  };
  readInk();

  let w = 1, h = 1, ratio = 1, cols = 1, rows = 1, cw = 8, ch = 12;
  // `lift` is what the pointer and clicks add; it shows inside a quiet zone as far as the zone's `pointer` share allows.
  let tones = new Float32Array(1), keep = new Float32Array(1), lift = new Float32Array(1), atlas: Atlas | null = null;
  let timer: ReturnType<typeof setTimeout> | 0 = 0, raf = 0, visible = true, paused = false, destroyed = false;
  const settingsTime = () => {
    const s = context.settings();
    return resolveDeterministicTime({ time: s.time, frame: s.frame, fps: s.fps ?? 30 });
  };
  let lockedTime: number | undefined = settingsTime();
  let clock = lockedTime ?? 0, last = 0, cost = 0, moving = true;
  const still = () => lockedTime !== undefined || !!(context.reducedMotion() ?? prefersReduced());
  const look = () => withCharset({ ...config.look(dark) }, kitCharset(context.kit));

  const layout = (o: GlyphFieldOptions) => {
    ch = clamp(typeof o.cellSize === 'number' && Number.isFinite(o.cellSize) ? o.cellSize : 11, 3, 96);
    cw = ch * clamp(typeof o.cellAspect === 'number' ? o.cellAspect : 1, 0.3, 2);
    // A very fine grid costs the CPU more than a background is worth: coarsen it past the cap.
    const cells = Math.ceil(w / cw) * Math.ceil(h / ch);
    if (cells > MAX_CELLS) { const k = Math.sqrt(cells / MAX_CELLS); cw *= k; ch *= k; }
    cols = Math.max(1, Math.ceil(w / cw)); rows = Math.max(1, Math.ceil(h / ch));
    if (tones.length !== cols * rows) { tones = new Float32Array(cols * rows); keep = new Float32Array(cols * rows); lift = new Float32Array(cols * rows); }
  };

  /** Every glyph (at each brightness, for the looks that tone with opacity) drawn once in the ink, then stamped per cell. */
  const atlasFor = (o: GlyphFieldOptions): Atlas => {
    const chars = Array.from(typeof o.charset === 'string' && o.charset.length > 1 ? o.charset : ' .:-=+*#');
    const dot = o.mark === 'dot' || (o.mark !== undefined && o.mark !== 'glyph' && !(typeof o.charset === 'string'));
    const order: Order = dot ? 'dot' : o.glyphOrder === 'scatter' ? 'scatter' : o.glyphOrder === 'text' ? 'text' : 'tone';
    const pw = Math.max(1, Math.round(cw * ratio)), ph = Math.max(1, Math.round(ch * ratio));
    const font = `${o.fontWeight ?? 500} ${ph * clamp(o.glyphScale ?? 0.8, 0.2, 1.4)}px ${o.font ?? 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'}`;
    const key = [ink, font, pw, ph, order, dot ? o.dotScale ?? 0.68 : chars.join('')].join('|');
    if (atlas?.key === key) return atlas;
    const glyphs = dot ? DOT_STEPS + 1 : chars.length, levels = order === 'scatter' || order === 'text' ? LEVELS : 1;
    const sheet = atlas?.canvas ?? document.createElement('canvas');
    sheet.width = pw * glyphs; sheet.height = ph * levels;
    const g = sheet.getContext('2d')!;
    g.clearRect(0, 0, sheet.width, sheet.height);
    g.fillStyle = ink; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let level = 0; level < levels; level++) {
      g.globalAlpha = levels === 1 ? 1 : (level + 1) / levels;
      for (let i = 1; i < glyphs; i++) {
        const x = i * pw + pw / 2, y = level * ph + ph / 2;
        if (dot) { g.beginPath(); g.arc(x, y, Math.sqrt(i / DOT_STEPS) * Math.min(pw, ph) * 0.5 * (o.dotScale ?? 0.68), 0, Math.PI * 2); g.fill(); }
        else g.fillText(chars[i], x, y);
      }
    }
    return (atlas = { key, canvas: sheet, order, glyphs, cw: pw, ch: ph });
  };

  /** How much of the field each cell keeps, 1 everywhere but round the content the look keeps clear. */
  const clearMap = (clear: GlyphFieldOptions['clear']) => {
    keep.fill(1);
    if (!clear) return;
    const zone = (x0: number, y0: number, zw: number, zh: number, feather: number, shape: 'ellipse' | 'rect') => {
      if (!(zw > 0 && zh > 0)) return;
      const cx = x0 + zw / 2, cy = y0 + zh / 2, fade = Math.max(1, feather * Math.min(w, h));
      // An ellipse that holds the whole box, as the field's own does.
      const rx = shape === 'ellipse' ? zw * 0.71 : zw / 2, ry = shape === 'ellipse' ? zh * 0.71 : zh / 2;
      for (let y = 0, k = 0; y < rows; y++) for (let x = 0; x < cols; x++, k++) {
        const dx = Math.abs((x + 0.5) * cw - cx), dy = Math.abs((y + 0.5) * ch - cy);
        const outside = shape === 'ellipse' ? (Math.hypot(dx / rx, dy / ry) - 1) * Math.min(rx, ry) : Math.max(dx - rx, dy - ry);
        keep[k] *= smooth(0, fade, outside);
      }
    };
    if (typeof HTMLElement !== 'undefined' && clear instanceof HTMLElement) { const b = boxIn(canvas, clear); zone(b.x, b.y, b.w, b.h, 0.3, 'ellipse'); return; }
    if (typeof clear !== 'object') return;
    if ('element' in clear) {
      const c = clear as FieldClearElement;
      if (!c.element?.isConnected) return;
      const b = boxIn(canvas, c.element), pad = c.padding ?? 0;
      zone(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, c.feather ?? 0.3, c.shape ?? 'ellipse');
      return;
    }
    if ('rects' in clear) {
      const c = clear as FieldClearRects, list = typeof c.rects === 'function' ? c.rects() : c.rects;
      const pad = c.padding ?? 8, soft = Math.max(1, c.softness ?? 28), strength = clamp(c.strength ?? 0.85, 0, 1), reach = pad + soft;
      const box = canvas.getBoundingClientRect();
      for (const r of list) {
        const left = r.left - box.left, top = r.top - box.top, right = left + r.width, bottom = top + r.height;
        if (right < -reach || bottom < -reach || left > w + reach || top > h + reach) continue;
        const x0 = Math.max(0, Math.floor((left - reach) / cw)), x1 = Math.min(cols - 1, Math.floor((right + reach) / cw));
        const y0 = Math.max(0, Math.floor((top - reach) / ch)), y1 = Math.min(rows - 1, Math.floor((bottom + reach) / ch));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const px = (x + 0.5) * cw, py = (y + 0.5) * ch;
          const d = Math.hypot(Math.max(left - px, 0, px - right), Math.max(top - py, 0, py - bottom));
          const k = y * cols + x;
          keep[k] = Math.min(keep[k], 1 - strength * (1 - smooth(pad, reach, d)));
        }
      }
      return;
    }
    const z = clear as FieldClearZone;
    zone(z.x * w, z.y * h, z.width * w, z.height * h, z.feather ?? 0.3, z.shape ?? 'ellipse');
  };

  const paint = (now: number) => {
    const begin = performance.now(), o = look(), rest = still();
    layout(o);
    const sheet = atlasFor(o);
    const speed = typeof o.speed === 'number' ? clamp(o.speed, 0, 5) : 1;
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
    last = now;
    if (lockedTime !== undefined) clock = lockedTime;
    else if (!rest) clock += dt * speed;

    let answering = false;
    if (source && sourceCanvas && sourcePen) {
      const [sw, sh] = source.resolution(w, h);
      if (sourceCanvas.width !== sw || sourceCanvas.height !== sh) { sourceCanvas.width = sw; sourceCanvas.height = sh; }
      sourcePen.setTransform(1, 0, 0, 1, 0, 0);
      sourcePen.globalAlpha = 1;
      sourcePen.fillStyle = '#000';
      sourcePen.fillRect(0, 0, sw, sh);
      moving = source.paint({ pen: sourcePen, width: sw, height: sh, w, h, scale: sw / w, now, still: rest, dark, box: element => boxIn(canvas, element) });
      const data = sourcePen.getImageData(0, 0, sw, sh).data;
      for (let y = 0, k = 0; y < rows; y++) {
        const sy = Math.min(sh - 1, Math.floor(((y + 0.5) / rows) * sh)) * sw;
        for (let x = 0; x < cols; x++, k++) tones[k] = data[(sy + Math.min(sw - 1, Math.floor(((x + 0.5) / cols) * sw))) * 4] / 255;
      }
    } else {
      sceneTones((o.scene ?? 'none') as FieldScene, tones, { cols, rows, width: w, height: h, cellWidth: cw, cellHeight: ch, scale: typeof o.scale === 'number' ? clamp(o.scale, 0.2, 6) : 1 }, clock);
      answering = true;
      moving = answer(o, now, rest) || speed > 0;
    }

    clearMap(o.clear);
    const zone = o.clear && typeof o.clear === 'object' && 'pointer' in o.clear ? (o.clear as { pointer?: number }).pointer : undefined;
    const share = clamp(typeof zone === 'number' ? zone : 0, 0, 1);
    const contrast = o.contrast ?? 1, brightness = o.brightness ?? 0, gamma = 1 / Math.max(0.05, o.gamma ?? 1), invert = !!o.invert;
    const plain = contrast === 1 && brightness === 0 && gamma === 1 && !invert;
    const { order, glyphs, cw: pw, ch: ph } = sheet, top = glyphs - 1;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0, k = 0; y < rows; y++) {
      const dy = Math.round(y * ch * ratio);
      for (let x = 0; x < cols; x++, k++) {
        let tone = tones[k];
        if (!plain) {
          tone = clamp((tone - 0.5) * contrast + 0.5 + brightness, 0, 1);
          if (gamma !== 1) tone = tone ** gamma;
          if (invert) tone = 1 - tone;
        }
        tone *= keep[k];
        if (answering) tone = Math.min(1, tone + lift[k] * (keep[k] + (1 - keep[k]) * share));
        // The looks that tone with opacity show a letter from the faintest tone; a ramp's first step is blank anyway.
        if (tone <= 0.008) continue;
        let glyph = 0, level = 0;
        if (order === 'tone' || order === 'dot') glyph = Math.round(Math.min(1, tone) * top);
        else {
          const pick = cellHash(x, y);
          // Text order reads the characters along the rows, each row a few on; the tone decides which cells show theirs.
          if (order === 'text') { if (tone < pick * 0.6) continue; glyph = 1 + ((x + y * 7) % top); level = Math.min(LEVELS, Math.ceil(tone * LEVELS * 1.4)) - 1; }
          else { glyph = 1 + Math.min(top - 1, Math.floor(pick * top)); level = Math.min(LEVELS, Math.ceil(tone * LEVELS)) - 1; }
          if (level < 0) continue;
        }
        if (glyph <= 0) continue;
        ctx.drawImage(sheet.canvas, glyph * pw, level * ph, pw, ph, Math.round(x * cw * ratio), dy, pw, ph);
      }
    }
    cost = cost * 0.8 + (performance.now() - begin) * 0.2;
    canvas.dataset.painted = '';
  };

  // A scene answers the pointer here too, in the plainest way: a soft light that follows it and lifts the characters it
  // passes, and one ring from a click. A preset with a source of its own (a simulation) takes the pointer itself.
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, on: false, glow: 0 };
  const rings: { x: number; y: number; at: number }[] = [];
  const RING_MS = 1600;
  const answer = (o: GlyphFieldOptions, now: number, rest: boolean) => {
    lift.fill(0);
    if (rest) { rings.length = 0; return false; }
    const s = context.settings(), lit = s.cursor !== false && (o.hover !== 'none' || !!o.effects?.length);
    pointer.glow += ((pointer.on && lit ? 1 : 0) - pointer.glow) * 0.3;
    pointer.x += (pointer.tx - pointer.x) * 0.45; pointer.y += (pointer.ty - pointer.y) * 0.45;
    if (pointer.glow > 0.02) {
      const radius = Math.max(40, h * 0.16), x0 = Math.max(0, Math.floor((pointer.x - radius * 2) / cw)), x1 = Math.min(cols - 1, Math.ceil((pointer.x + radius * 2) / cw));
      const y0 = Math.max(0, Math.floor((pointer.y - radius * 2) / ch)), y1 = Math.min(rows - 1, Math.ceil((pointer.y + radius * 2) / ch));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d2 = ((x + 0.5) * cw - pointer.x) ** 2 + ((y + 0.5) * ch - pointer.y) ** 2, g = Math.exp(-d2 / (radius * radius)) * pointer.glow, k = y * cols + x;
        lift[k] += g * (0.14 + 0.7 * tones[k]);
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i], age = (now - ring.at) / RING_MS;
      if (age >= 1) { rings.splice(i, 1); continue; }
      // Opens fast and eases to a stop at about 0.44 of the stage height, fading as it goes.
      const r = (1 - (1 - age) ** 3) * h * 0.44, band = Math.max(ch * 1.2, 14), fade = (1 - age) ** 1.5;
      const x0 = Math.max(0, Math.floor((ring.x - r - band * 2) / cw)), x1 = Math.min(cols - 1, Math.ceil((ring.x + r + band * 2) / cw));
      const y0 = Math.max(0, Math.floor((ring.y - r - band * 2) / ch)), y1 = Math.min(rows - 1, Math.ceil((ring.y + r + band * 2) / ch));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d = Math.hypot((x + 0.5) * cw - ring.x, (y + 0.5) * ch - ring.y) - r, g = Math.exp(-((d / band) ** 2)) * fade, k = y * cols + x;
        lift[k] += g * (0.3 + 0.6 * tones[k]);
      }
    }
    return rings.length > 0 || Math.abs((pointer.on && lit ? 1 : 0) - pointer.glow) > 0.02;
  };
  const INTERACTIVE = 'button, a, input, select, summary, textarea, label';
  const place = (event: PointerEvent) => { const box = canvas.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  const onMove = (event: PointerEvent) => { const p = place(event); pointer.tx = p.x; pointer.ty = p.y; if (!pointer.on) { pointer.on = true; pointer.x = p.x; pointer.y = p.y; } kick(); };
  const onLeave = () => { pointer.on = false; kick(); };
  const onDown = (event: PointerEvent) => {
    const s = context.settings();
    if (event.button !== 0 || s.tap === false || s.cursor === false || still() || (typeof Element !== 'undefined' && event.target instanceof Element && !!event.target.closest(INTERACTIVE))) return;
    const p = place(event);
    rings.push({ x: p.x, y: p.y, at: performance.now() });
    if (rings.length > 4) rings.shift();
    kick();
  };
  if (!source) {
    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerleave', onLeave);
    host.addEventListener('pointercancel', onLeave);
    host.addEventListener('pointerdown', onDown);
  }

  const idle = () => destroyed || paused || !visible || document.hidden;
  const stopScheduled = () => {
    if (timer) { clearTimeout(timer); timer = 0; }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  const tick = (now: number) => {
    raf = 0;
    if (idle()) { last = 0; return; }
    paint(now);
    // A still frame, deterministic time/frame, or a simulation that has settled waits for kick(). A frame never takes more than a fifth of the time.
    if (lockedTime === undefined && !still() && moving) timer = setTimeout(() => { timer = 0; if (!idle()) raf = requestAnimationFrame(tick); }, Math.max(1000 / (source ? SOURCE_FPS : SCENE_FPS), cost * 5));
  };
  const kick = () => { if (lockedTime === undefined && !raf && !timer && !idle()) raf = requestAnimationFrame(tick); };
  const redraw = () => {
    if (destroyed) return;
    if (lockedTime !== undefined) {
      stopScheduled();
      paint(performance.now());
      return;
    }
    if (!idle()) { if (timer) { clearTimeout(timer); timer = 0; } if (!raf) raf = requestAnimationFrame(tick); }
  };

  const resize = () => {
    if (destroyed) return;
    ratio = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
    w = Math.max(1, canvas.clientWidth || host.clientWidth || 1);
    h = Math.max(1, canvas.clientHeight || host.clientHeight || 1);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    redraw();
  };
  resize();

  const sizer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  sizer?.observe(host);
  const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; last = 0; if (visible) kick(); }, { rootMargin: '64px' }) : null;
  seen?.observe(host);
  const resume = () => { last = 0; redraw(); };
  document.addEventListener('visibilitychange', resume);
  const motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  motion?.addEventListener?.('change', resume);
  const retheme = () => { if (destroyed) return; dark = isDark(host); readInk(); redraw(); };
  const scheme = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  scheme?.addEventListener?.('change', retheme);
  const themes = typeof MutationObserver === 'function' ? new MutationObserver(retheme) : null;
  for (const root of [document.documentElement, document.body]) if (root) themes?.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-mode', 'style'] });
  // A text-shaped clear follows the page as it scrolls; a still frame would otherwise keep the old place.
  const scrolled = () => { if (typeof look().clear === 'object' && look().clear && 'rects' in (look().clear as object)) redraw(); };
  addEventListener('scroll', scrolled, { passive: true, capture: true });
  // Glyphs drawn before the page's fonts arrive are drawn again in them.
  const fonts = typeof document.fonts === 'object' ? document.fonts : null;
  const fontsReady = () => { atlas = atlas && { ...atlas, key: '' }; redraw(); };
  fonts?.addEventListener?.('loadingdone', fontsReady);

  const seek = (seconds: number) => {
    if (destroyed || !Number.isFinite(seconds)) return;
    lockedTime = Math.max(0, seconds);
    clock = lockedTime;
    stopScheduled();
    paint(performance.now());
  };

  return {
    field: null,
    canvas,
    kick,
    still,
    refresh() {
      if (destroyed) return;
      const fixed = settingsTime();
      if (fixed !== undefined) { lockedTime = fixed; clock = fixed; }
      else if (lockedTime !== undefined && context.settings().time === undefined && context.settings().frame === undefined) {
        lockedTime = undefined;
      }
      dark = isDark(host); readInk(); redraw();
    },
    play() {
      if (!paused && lockedTime === undefined) return;
      paused = false;
      lockedTime = settingsTime();
      last = 0;
      redraw();
    },
    pause() { paused = true; stopScheduled(); },
    seek,
    renderFrame(seconds?: number) {
      if (destroyed) return;
      if (typeof seconds === 'number' && Number.isFinite(seconds)) { seek(seconds); return; }
      stopScheduled();
      paint(performance.now());
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (timer) clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
      sizer?.disconnect(); seen?.disconnect(); themes?.disconnect();
      document.removeEventListener('visibilitychange', resume);
      motion?.removeEventListener?.('change', resume);
      scheme?.removeEventListener?.('change', retheme);
      removeEventListener('scroll', scrolled, { capture: true });
      fonts?.removeEventListener?.('loadingdone', fontsReady);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('pointercancel', onLeave);
      host.removeEventListener('pointerdown', onDown);
      canvas.remove();
      styles.restore();
    },
  };
}
