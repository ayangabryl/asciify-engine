import type { GlyphFieldOptions } from '../field';
import { clamp, handle, house, kitNow, mountSurface, styleKeeper, type KitHandle, type KitOptions, type Surface } from './core';

export type VoicePalette = 'mono' | 'aurora' | 'cobalt' | 'ember' | 'brand' | readonly string[];
export type VoiceState = 'idle' | 'listening' | 'thinking' | 'done';
export type VoiceMode = 'dots' | 'ascii' | 'braille';

export interface VoiceOrbOptions extends KitOptions {
  /** `mono` draws in the ink; `aurora`, `cobalt`, `ember`, `brand` or your own hex stops tint the sphere, sliding as the voice gets louder. Default `aurora`. */
  palette?: VoicePalette;
  /** Render finish: `'dots'` (crisp circular halftone matrix), `'ascii'` (fine square glyph lattice), or `'braille'`. */
  mode?: VoiceMode;
  /** The starting level, 0–1. Default 0. */
  level?: number;
  /** Swell the element by up to 10% with the level (sets `scale`). It also sets `--ascii-level` either way. Default true. */
  swell?: boolean;
}

export interface VoiceOrbHandle extends KitHandle<VoiceOrbOptions> {
  /** The voice's loudness, 0–1. The orb follows it with a fast attack and a slower release. */
  level(value: number): void;
  /** Listening: the orb follows `level()` (or the microphone). */
  listen(): void;
  /** Thinking: a slow low hum while the reply is worked out. Stops the microphone. */
  think(): void;
  /** Done: the level falls away over 420ms. Stops the microphone. */
  done(): void;
  /** Back to rest. Stops the microphone. */
  idle(): void;
  /** Asks for the microphone (only now) and listens to it. Resolves false when it is unavailable or refused. */
  mic(): Promise<boolean>;
  readonly state: VoiceState;
  /** The level the orb is drawing now, after smoothing. */
  readonly current: number;
}

export const VOICE_PALETTES: Record<'aurora' | 'cobalt' | 'ember' | 'brand', readonly string[]> = {
  aurora: ['#2dd4bf', '#60a5fa', '#a78bfa', '#f472b6'],
  cobalt: ['#38bdf8', '#60a5fa', '#818cf8', '#e0f2fe'],
  ember: ['#fb923c', '#f59e0b', '#fcd34d', '#fff7ed'],
  brand: ['#ffb000', '#ffd84d', '#fff3c4'],
};
const DEFAULTS = { palette: 'aurora' as VoicePalette, swell: true };
// Tone is GAIN x the painted luminance, so painted greys stay low enough to carry full colour.
const GAIN = 2.2;

const stopsOf = (palette: VoicePalette) => (palette === 'mono' ? [] : typeof palette === 'string' ? [...(VOICE_PALETTES[palette as keyof typeof VOICE_PALETTES] ?? VOICE_PALETTES.aurora)] : [...palette]);
function mixStops(stops: string[], u: number) {
  if (stops.length === 1) return stops[0];
  const wrapped = ((u % 1) + 1) % 1;
  const x = wrapped * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const [a, b] = [stops[i], stops[i + 1]].map(hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) || 0));
  return `rgb(${a.map((v, c) => Math.round(v + (b[c] - v) * f)).join(' ')})`;
}

/**
 * ElevenLabs-inspired circular fluid voice orb:
 * - Mathematically symmetric circular clip with tight concentric Fresnel rim highlight
 * - 4 counter-orbiting organic caustic plasma lobes that swell smoothly with audio level
 * - Zero lumpy outside bleed; clean dark obsidian core contrast so dots/glyphs read as a jewel-like sphere
 */
export function paintOrb(pen: CanvasRenderingContext2D, w: number, h: number, sec: number, lv: number, stops: string[]) {
  const shade = (tone: number) => { const v = Math.round((clamp(tone) * 255) / GAIN); return `rgb(${v} ${v} ${v})`; };
  const cx = w / 2, cy = h / 2;
  const r = Math.min(w, h) * (0.42 + 0.03 * lv);
  const gain = 0.88 + 0.36 * lv;
  const speed = 0.55 + 0.85 * lv;

  pen.fillStyle = '#000';
  pen.fillRect(0, 0, w, h);

  // Tight, perfectly concentric atmospheric aura right outside the orb rim
  const halo = pen.createRadialGradient(cx, cy, r * 0.94, cx, cy, r * 1.13);
  halo.addColorStop(0, shade(0.24 * gain));
  halo.addColorStop(0.55, shade(0.08 * gain));
  halo.addColorStop(1, '#000');
  pen.fillStyle = halo;
  pen.beginPath();
  pen.arc(cx, cy, r * 1.13, 0, Math.PI * 2);
  pen.fill();

  pen.save();
  pen.beginPath();
  pen.arc(cx, cy, r, 0, Math.PI * 2);
  pen.clip();

  // Deep spherical glass base
  const base = pen.createRadialGradient(cx - r * 0.22, cy - r * 0.24, r * 0.05, cx, cy, r * 1.05);
  base.addColorStop(0, shade(0.32 * gain));
  base.addColorStop(0.58, shade(0.14 * gain));
  base.addColorStop(1, shade(0.06));
  pen.fillStyle = base;
  pen.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Four orbiting fluid caustic lobes (smooth multi-frequency plasma motion inside the sphere)
  pen.globalCompositeOperation = 'lighter';
  const lobes = [
    { ang: sec * speed * 0.92, dist: 0.34, rad: 0.72, amp: 0.56 },
    { ang: -sec * speed * 0.68 + 2.1, dist: 0.42, rad: 0.64, amp: 0.48 },
    { ang: sec * speed * 1.24 + 4.0, dist: 0.28, rad: 0.54, amp: 0.42 },
    { ang: -sec * speed * 0.45 + 5.2, dist: 0.48, rad: 0.58, amp: 0.34 },
  ];
  for (const lobe of lobes) {
    const lx = cx + Math.cos(lobe.ang) * r * (lobe.dist + 0.06 * lv);
    const ly = cy + Math.sin(lobe.ang * 1.13) * r * (lobe.dist + 0.05 * lv);
    const lr = r * (lobe.rad + 0.12 * lv);
    const grad = pen.createRadialGradient(lx, ly, 0, lx, ly, lr);
    grad.addColorStop(0, shade(lobe.amp * gain));
    grad.addColorStop(0.45, shade(lobe.amp * 0.46 * gain));
    grad.addColorStop(1, '#000');
    pen.fillStyle = grad;
    pen.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Flowing curved interior silk band
  const bandA = sec * speed * 0.5;
  pen.strokeStyle = shade(0.22 * gain);
  pen.lineWidth = Math.max(1.5, r * (0.09 + 0.04 * lv));
  for (let k = 0; k < 2; k++) {
    const phi = bandA + k * 1.65;
    pen.beginPath();
    pen.ellipse(
      cx + Math.cos(phi) * r * 0.1,
      cy + Math.sin(phi * 0.8) * r * 0.08,
      r * (0.78 + 0.08 * Math.sin(phi)),
      r * (0.32 + 0.14 * Math.abs(Math.cos(phi))),
      phi * 0.7,
      0,
      Math.PI * 2,
    );
    pen.stroke();
  }

  // Crisp 3D Fresnel glass rim highlight so the orb reads as a mathematically clean sphere
  const rim = pen.createRadialGradient(cx, cy, r * 0.72, cx, cy, r);
  rim.addColorStop(0, '#000');
  rim.addColorStop(0.76, shade(0.14 * gain));
  rim.addColorStop(0.95, shade(0.56 * gain));
  rim.addColorStop(1, shade(0.28 * gain));
  pen.fillStyle = rim;
  pen.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Subtle upper-left specular glint
  const glint = pen.createRadialGradient(cx - r * 0.36, cy - r * 0.36, 0, cx - r * 0.36, cy - r * 0.36, r * 0.38);
  glint.addColorStop(0, shade(0.48 * gain));
  glint.addColorStop(0.5, shade(0.14 * gain));
  glint.addColorStop(1, '#000');
  pen.fillStyle = glint;
  pen.fillRect(cx - r, cy - r, r * 2, r * 2);

  pen.restore();
  pen.globalCompositeOperation = 'source-over';
  if (!stops.length) return;

  // Iridescent dual-axis colour weave preserving exact spherical luminance
  pen.globalCompositeOperation = 'color';
  const turn = sec * 0.42;
  const shift = lv * 0.35 + sec * 0.04;
  const tint = pen.createLinearGradient(
    cx - Math.cos(turn) * r * 1.1,
    cy - Math.sin(turn) * r * 1.1,
    cx + Math.cos(turn) * r * 1.1,
    cy + Math.sin(turn) * r * 1.1,
  );
  tint.addColorStop(0, mixStops(stops, shift));
  tint.addColorStop(0.36, mixStops(stops, shift + 0.28));
  tint.addColorStop(0.7, mixStops(stops, shift + 0.56));
  tint.addColorStop(1, mixStops(stops, shift + 0.82));
  pen.fillStyle = tint;
  pen.fillRect(0, 0, w, h);
  pen.globalCompositeOperation = 'source-over';
}

/** A voice orb of characters that swells with the voice, hums while thinking and settles when done. */
export function voiceOrb(element: HTMLElement, options: VoiceOrbOptions = {}): VoiceOrbHandle {
  const state = { current: { ...DEFAULTS, ...options } };
  const styles = styleKeeper();
  let phase: VoiceState = 'idle', at = 0, raw = clamp(state.current.level ?? 0), shown = raw, from = 0, then = 0;
  let stops = stopsOf(state.current.palette), surface: Surface | null = null;
  let mic: { stream: MediaStream; context: AudioContext; read: () => number } | null = null, asking = 0;
  const look = (): GlyphFieldOptions => {
    const mode = state.current.mode;
    const base: GlyphFieldOptions = mode === 'dots'
      ? {
          mark: 'dot', charset: ' ·∙•●', cellSize: 4, cellAspect: 1, dotScale: 0.92, fit: 'cover',
          color: stops.length ? 'source' : 'ink', contrast: GAIN, brightness: GAIN / 2 - 0.5, saturation: 1.35,
        }
      : mode === 'braille'
        ? {
            mark: 'glyph', charset: ' ⠁⠃⠇⡇⣇⣧⣷⣿', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 500,
            cellSize: 5, cellAspect: 0.82, glyphScale: 0.96, fit: 'cover',
            color: stops.length ? 'source' : 'ink', contrast: GAIN, brightness: GAIN / 2 - 0.5, saturation: 1.35,
          }
        : {
            mark: 'glyph', charset: ' ·∙•◦○◉●', font: '"Geist Mono", ui-monospace, monospace', fontWeight: 500,
            cellSize: 4.5, cellAspect: 1, glyphScale: 0.95, fit: 'cover',
            color: stops.length ? 'source' : 'ink', contrast: GAIN, brightness: GAIN / 2 - 0.5, saturation: 1.38,
          };
    return { ...base, ...state.current.look };
  };
  const canvasStyle = (s: Surface) => { s.canvas.style.filter = !s.dark() && stops.length ? 'brightness(.68) saturate(1.35)' : ''; };
  const swell = (lv: number) => {
    element.style.setProperty('--ascii-level', lv.toFixed(3));
    if (state.current.swell) styles.set(element, 'scale', String(1 + lv * 0.1));
  };

  const target = (now: number) => {
    if (phase === 'listening') return mic ? mic.read() : raw;
    if (phase === 'thinking') return 0.2 + 0.1 * Math.sin((now - at) / 120);
    if (phase === 'done') return from * (1 - house(clamp((now - at) / 420)));
    return raw;
  };

  surface = mountSurface({
    host: element,
    outset: Math.round((element.offsetWidth || 0) * 0.08),
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    kit: state,
    reducedMotion: () => state.current.reducedMotion,
    onTheme: () => surface && canvasStyle(surface),
    onFail: () => { surface = null; },
    paint: ({ pen, w, h, now, still }) => {
      const dt = then ? Math.min(64, now - then) : 16;
      then = now;
      const want = clamp(target(now));
      if (still || phase === 'done') shown = want;
      else shown += (want - shown) * (1 - (1 - (want > shown ? 0.45 : 0.12)) ** (dt / 16.7));
      if (!still) swell(shown);
      paintOrb(pen, w, h, still ? 0 : now / 1000, shown, stops);
      return true;
    },
  });
  if (surface) canvasStyle(surface);

  const endMic = () => {
    asking++;
    if (!mic) return;
    mic.stream.getTracks().forEach(track => track.stop());
    void mic.context.close().catch(() => {});
    mic = null;
  };
  const show = (next: VoiceState) => {
    if (next !== 'listening') endMic();
    if (next === 'done') from = shown;
    phase = next; at = kitNow(state);
    element.dataset.state = next;
    if (!surface) swell(next === 'listening' ? raw : 0);
    surface?.kick();
  };

  return handle(() => surface, state, next => {
    stops = stopsOf(next.palette);
    if (next.level !== undefined) raw = clamp(next.level);
    surface?.refresh();
    if (surface) canvasStyle(surface);
  }, {
    level(value: number) { raw = clamp(Number.isFinite(value) ? value : 0); if (!surface && phase === 'listening') swell(raw); surface?.kick(); },
    listen: () => show('listening'),
    think: () => show('thinking'),
    done: () => show('done'),
    idle: () => { raw = 0; show('idle'); },
    async mic() {
      endMic();
      const ticket = asking, media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
      const Context = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
      if (!media?.getUserMedia || !Context) return false;
      let stream: MediaStream;
      try { stream = await media.getUserMedia({ audio: true }); } catch { return false; }
      if (ticket !== asking) { stream.getTracks().forEach(track => track.stop()); return false; }
      const context = new Context(), analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      mic = {
        stream, context,
        read() {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
          return Math.sqrt(sum / samples.length) * 5;
        },
      };
      show('listening');
      return true;
    },
    get state() { return phase; },
    get current() { return shown; },
  }, () => {
    endMic();
    styles.restore();
    element.style.removeProperty('--ascii-level');
    delete element.dataset.state;
  });
}

export const VOICE_ORB_DEFAULTS = DEFAULTS;
