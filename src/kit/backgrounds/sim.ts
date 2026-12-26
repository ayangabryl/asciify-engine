import type { FieldMark, GlyphField, GlyphFieldOptions } from '../../field';
import { resolveDeterministicTime, type FieldRect } from '../../field/field-model';
import { clearOf, type BackgroundContext, type BackgroundPreset, type BackgroundRun, type BackgroundSettings } from '../background';
import { isDark, mountSurface, resolveColor, type PaintFrame } from '../core';
import { SHADER_PALETTES, singleColorToFiveStops } from '../shader-palettes';
import { mountCpuField, wantsCpuField, type CpuField } from './cpu';
import { FIELD_GRAPHITE, LETTERS, RAMP, SIM_GRAPHITE, applyAccentToRamp, createOverrideCleaner, deterministicOptions, ownsTap, pointerLook, glyphCells, dotCells, lettersLook, markOf } from './gpu';
import { soften, type TapStyle } from '../../surface/surface-tap';

/**
 * A simulation drawn into a tone grid each frame. The grid is the field's source: one value per source pixel, 0 empty to 1
 * dense. `step` advances it by `dt` seconds (already scaled by speed) and returns whether it is still moving; a simulation
 * that returns false while nothing is happening costs nothing until the pointer wakes it.
 */
export interface Simulation {
  /** A new size: rebuild the grids. */
  resize(cols: number, rows: number): void;
  /** Moves the simulation on; returns true while anything still changes. */
  step(dt: number, speed: number): boolean;
  /** Writes tones (0–1) into `out`, cols × rows. */
  render(out: Float32Array): void;
  /** Pointer at a grid position, with its movement since the last event in cells. */
  move?(x: number, y: number, dx: number, dy: number): void;
  /** A click at a grid position; `tap` is the asked-for response (`'surface'` by default). */
  press?(x: number, y: number, tap?: TapStyle): void;
  leave?(): void;
  /** Optional hook called during deterministic `seek()` / `time` / `frame` playback to advance from `fromTime` (`-1` on fresh reset) to `toTime`. */
  seekStep?(fromTime: number, toTime: number, speed: number): void;
  /**
   * The page's content over the stage, cols × rows, 0 open ground to 1 content (the `clear` rects, grown by the clear map's
   * halo and softened), handed over on each press and then every few frames while `wantsSurface()` holds.
   */
  surface?(mask: Float32Array): void;
  wantsSurface?(): boolean;
}

export interface SimSpec {
  id: string; name: string; description: string;
  cellSize: number; speed?: number; charset: string; opacity?: number;
  /** Default mark when neither `mark` nor `charset` is specified. Default `'glyph'`. */
  mark?: FieldMark;
  /** Grid cells per CSS pixel along the long side, before the cap. Default 1/3. */
  detail?: number;
  create(seed: number): Simulation;
  /** The preset's own tone settings. */
  tune?: (s: BackgroundSettings) => GlyphFieldOptions;
  /** Its default ink per ground. Default the field graphite. */
  graphite?: { light: string; dark: string };
  /** Optional tone remapping for opaque per-pixel shader finishes (leaves Plain mode untouched). */
  shaderTone?: (v: number) => number;
  /** How far round a `clear` element the field fades, as a share of the shorter side. Default 0.3. */
  feather?: number;
}

/**
 * Letters as a lit texture: every cell keeps one character from `a-zA-Z0-9` and the tone sets how brightly it shows, so the
 * simulations read as a dark screen of type that glows where something happens. Fine cells, twice as tall as wide. With
 * `texture: 'ramp'` the same simulation is written in a plain ramp instead, lifted so its quiet tones still reach a character.
 */
export const SCATTER_LOOK = {
  charset: LETTERS,
  tune: (s: BackgroundSettings): GlyphFieldOptions => markOf(s, 'glyph') === 'dot' ? {}
    : s.texture === 'ramp' ? { glyphOrder: 'tone', charset: s.charset ?? RAMP, brightness: -0.03, gamma: 1.8 }
    : lettersLook(s, null),
};
export { SIM_GRAPHITE };

const MAX_GRID = 240;
const SHADER_MAX_GRID = 360;
const INTERACTIVE = 'button, a, input, select, summary, textarea, label';

/** A small seeded generator, so a preset's ambient structure is the same on every visit. */
export function rng(seed: number) {
  let a = (Math.floor(seed * 2654435761) ^ 0x2545f491) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A background preset driven by a CPU simulation on a coarse grid: characters or dots in the theme's ink (or any `look.mark`),
 * the pointer and presses fed to the simulation, a still frame under reduced motion, and no frames at all once it settles.
 */
export function simPreset(spec: SimSpec): BackgroundPreset {
  return {
    id: spec.id, name: spec.name, description: spec.description, cellSize: spec.cellSize, speed: spec.speed ?? 1, cursor: true, opacity: spec.opacity,
    mount(context) { return mountSim(context, spec); },
  };
}

function mountSim(context: BackgroundContext, spec: SimSpec): BackgroundRun | null {
  const { host } = context;
  let activeSeed = context.settings().seed ?? 1;
  let sim = spec.create(activeSeed);
  let cols = 0, rows = 0, tones = new Float32Array(1), pixels: ImageData | null = null, last = 0, lastX = NaN, lastY = NaN, settled = false;
  let mask = new Float32Array(0), surfaceFrame = 0;
  const fixedTime = () => {
    const s = context.settings();
    return resolveDeterministicTime({ time: s.time, frame: s.frame, fps: s.fps ?? 30 });
  };
  let lockedTime: number | undefined = fixedTime();
  let seekApplied = -1;
  let simTime = -1;
  let simSpeed = context.settings().speed;
  let mountedDark: (() => boolean) | null = null;
  const cleanOverrides = createOverrideCleaner();

  const advanceTo = (target: number) => {
    const clamped = Math.max(0, target);
    const speed = context.settings().speed;
    if (cols <= 0 || rows <= 0) {
      simTime = -1;
      seekApplied = -1;
      return;
    }
    if (simTime >= 0 && clamped >= simTime && speed === simSpeed) {
      if (sim.seekStep) {
        sim.seekStep(simTime, clamped, speed);
      } else {
        const delta = clamped - simTime;
        if (delta > 1e-9) {
          const steps = Math.min(1800, Math.max(1, Math.round(delta * 60)));
          const stepDt = delta / steps;
          for (let i = 0; i < steps; i++) sim.step(stepDt, speed);
        }
      }
    } else {
      sim = spec.create(activeSeed);
      sim.resize(cols, rows);
      if (sim.seekStep) {
        sim.seekStep(-1, clamped, speed);
      } else if (clamped > 0) {
        const steps = Math.min(1800, Math.max(1, Math.round(clamped * 60)));
        const stepDt = clamped / steps;
        for (let i = 0; i < steps; i++) sim.step(stepDt, speed);
      }
    }
    simTime = clamped;
    simSpeed = speed;
    seekApplied = clamped;
    last = 0;
    settled = false;
  };
  // The content the page keeps clear, as the medium a press travels over: what the field already fades behind is what the wave meets.
  const readSurface = () => {
    if (!sim.surface || !cols) return;
    const s = context.settings(), clear = s.clear;
    const rects: readonly FieldRect[] | null = typeof clear === 'function' ? clear() : Array.isArray(clear) ? clear : clear ? [(clear as HTMLElement).getBoundingClientRect()] : null;
    if (mask.length !== cols * rows) mask = new Float32Array(cols * rows); else mask.fill(0);
    if (rects && rects.length) {
      const box = host.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const kx = cols / box.width, ky = rows / box.height, halo = s.clearMap.padding + s.clearMap.softness * 0.6;
      for (let n = 0; n < rects.length; n++) {
        const r = rects[n];
        const x0 = Math.max(0, Math.floor((r.left - halo - box.left) * kx)), x1 = Math.min(cols, Math.ceil((r.left + r.width + halo - box.left) * kx));
        const y0 = Math.max(0, Math.floor((r.top - halo - box.top) * ky)), y1 = Math.min(rows, Math.ceil((r.top + r.height + halo - box.top) * ky));
        for (let y = y0; y < y1; y++) mask.fill(1, y * cols + x0, y * cols + Math.max(x0, x1));
      }
      soften(mask, cols, rows, 2);
    }
    sim.surface(mask);
  };
  const look = (): GlyphFieldOptions => {
      const s = context.settings();
      const dark = mountedDark ? mountedDark() : isDark(host);
      const surface = s.finish ?? 'plain';
      const shaderChars = surface === 'ascii' || surface === 'hybrid' || surface === 'mercury' || surface === 'prism' || surface === 'foil' || surface === 'silk';
      const rawMark = markOf(s, spec.mark ?? 'glyph');
      const mark = !s.mark && shaderChars && rawMark === 'dot' ? 'glyph' : rawMark;
      const accentHex = s.accent ? (resolveColor(s.accent, host) ?? s.accent) : undefined;
      let ramp: string[] | undefined = s.ramp;
      if (!ramp && surface !== 'plain') {
        const customInk = context.ink(dark);
        if (customInk && customInk !== '#8f8d86' && customInk !== '#7d7b75' && customInk !== '#9a9891') {
          ramp = singleColorToFiveStops(customInk) ?? [...SHADER_PALETTES['thermal-violet']];
        } else {
          ramp = [...SHADER_PALETTES['thermal-violet']];
        }
      }
      ramp = applyAccentToRamp(ramp, accentHex);
      const ditherMark = s.dither > 0.05 && !s.mark && !s.charset && surface === 'plain' ? 'bayer' as const : undefined;
      return cleanOverrides({
        color: 'ink', shade: 0, background: 'transparent', levels: 'none', blend: 'on', maxPixelRatio: 2, hover: 'none',
        ...(mark === 'dot' ? { mark: 'dot', ...dotCells(s) } : { mark, charset: s.charset ?? spec.charset, ...glyphCells(s) }),
        clear: clearOf(s, { padding: 0, feather: spec.feather ?? 0.3, shape: 'ellipse' }),
        ...spec.tune?.(s),
        ramp: ramp ?? [],
        surface,
        ...(s.mark && s.mark !== 'glyph' && s.mark !== 'dot' ? { mark: s.mark } : ditherMark ? { mark: ditherMark } : {}),
        ...(s.dither > 0 ? { blend: 'on' as const } : {}),
        ...(accentHex ? { highlight: accentHex } : {}),
        ...(s.hoverOptions ? { hoverOptions: s.hoverOptions } : {}),
        ...(s.clickOptions ? { clickOptions: s.clickOptions } : {}),
        ...(s.post ? { post: s.post } : {}),
        ...(s.depth !== undefined ? { depth: s.depth } : {}),
        ...(s.scope !== undefined ? { scope: s.scope } : {}),
        ...(s.sample !== undefined ? { sample: s.sample } : {}),
        ...(s.glyphOrder !== undefined ? { glyphOrder: s.glyphOrder } : {}),
        ...(s.brightness !== undefined ? { brightness: s.brightness } : {}),
        ...(s.contrast !== undefined ? { contrast: s.contrast } : {}),
        ...(s.gamma !== undefined ? { gamma: s.gamma } : {}),
        ...(s.invert !== undefined ? { invert: s.invert } : {}),
        ...(s.saturation !== undefined ? { saturation: s.saturation } : {}),
        ...(s.vignette !== undefined ? { vignette: s.vignette } : {}),
        ...(s.onClick ? { onClick: s.onClick } : {}),
        ...(s.onHover ? { onHover: s.onHover } : {}),
        ...(deterministicOptions(s) as GlyphFieldOptions),
        // A shader hover or tap, or an effect of the page's own, draws over the simulation, beside its own answer to the pointer.
        ...pointerLook(s, false, s.effects ?? []), ...s.look,
      });
    };
  // A ramp draws every character at full ink, so it takes the quieter graphite the scenes use.
  const own = spec.graphite ?? FIELD_GRAPHITE;
  const graphite = () => (context.settings().texture === 'ramp' && own === SIM_GRAPHITE ? FIELD_GRAPHITE : own);
  const resolution = (w: number, h: number): [number, number] => {
      const opaque = (context.settings().finish ?? 'plain') !== 'plain';
      const detail = opaque ? Math.max(spec.detail ?? 1 / 3, 1 / 3) : (spec.detail ?? 1 / 3);
      const cap = opaque ? SHADER_MAX_GRID : MAX_GRID;
      const k = Math.min(detail, cap / Math.max(w, h));
      return [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))];
    };
  const paint = ({ pen, width, height, now, still }: PaintFrame) => {
      const s = context.settings();
      const nextSeed = s.seed ?? 1;
      const seedChanged = nextSeed !== activeSeed;
      if (seedChanged) {
        activeSeed = nextSeed;
        sim = spec.create(activeSeed);
        simTime = -1;
        seekApplied = -1;
      }
      if (width !== cols || height !== rows || seedChanged) {
        cols = width; rows = height;
        tones = new Float32Array(cols * rows);
        pixels = pen.createImageData(cols, rows);
        sim.resize(cols, rows);
        simTime = -1;
        seekApplied = -1;
        settled = false;
      }
      const fixed = lockedTime ?? fixedTime();
      let moving = false;
      if (fixed !== undefined) {
        if (seekApplied !== fixed || simSpeed !== s.speed) advanceTo(fixed);
      } else {
        simTime = -1;
        const dt = last ? Math.min(0.05, Math.max(0, now - last) / 1000) : 1 / 60;
        last = now;
        const speed = s.speed;
        if (sim.surface && sim.wantsSurface?.() && ++surfaceFrame % 4 === 0) readSurface();
        moving = still ? false : sim.step(dt, speed);
      }
      sim.render(tones);
      const mapTone = (s.finish ?? 'plain') !== 'plain' ? spec.shaderTone : undefined;
      const data = pixels!.data;
      for (let i = 0, k = 0; i < tones.length; i++, k += 4) {
        const raw = mapTone ? mapTone(tones[i]) : tones[i];
        const v = raw <= 0 ? 0 : raw >= 1 ? 255 : (raw * 255) | 0;
        data[k] = data[k + 1] = data[k + 2] = v;
        data[k + 3] = 255;
      }
      pen.putImageData(pixels!, 0, 0);
      settled = !moving;
      if (settled) last = 0;
      return moving;
    };
  // No hardware graphics: the simulation already runs on the CPU, so its tones are drawn as characters on a 2D canvas.
  const cpuMode = wantsCpuField(context);
  const surface = cpuMode
    ? mountCpuField({ context, look, graphite, source: { resolution, paint } })
    : mountSurface({
      host, kit: context.kit, layer: 'under', look, resolution, paint,
      ink: dark => context.ink(dark) ?? (dark ? graphite().dark : graphite().light),
      reducedMotion: context.reducedMotion,
      onFail: () => context.onFail(),
    });
  if (!surface) return null;
  if (!cpuMode && 'dark' in surface) mountedDark = surface.dark;

  const at = (event: PointerEvent) => {
    const box = host.getBoundingClientRect();
    return box.width && box.height ? [((event.clientX - box.left) / box.width) * cols, ((event.clientY - box.top) / box.height) * rows] : null;
  };
  const off = (event: PointerEvent) => context.settings().cursor === false || surface.still() || (typeof Element !== 'undefined' && event.target instanceof Element && !!event.target.closest(INTERACTIVE));
  const move = (event: PointerEvent) => {
    const s = context.settings();
    // Avoid double-hover fighting when the caller explicitly overrides `hover` with a named or custom GPU hover.
    if (s.cursor !== true || off(event)) return;
    const p = at(event);
    if (!p) return;
    const dx = Number.isNaN(lastX) ? 0 : p[0] - lastX, dy = Number.isNaN(lastY) ? 0 : p[1] - lastY;
    lastX = p[0]; lastY = p[1];
    sim.move?.(p[0], p[1], dx, dy);
    surface.kick();
  };
  const down = (event: PointerEvent) => {
    const tap = context.settings().tap;
    if (event.button !== 0 || tap === false || ownsTap(context.settings()) || off(event)) return;
    const p = at(event);
    if (!p) return;
    readSurface();
    sim.press?.(p[0], p[1], tap === 'ring' || tap === 'surface' ? tap : undefined);
    surface.kick();
  };
  const leave = () => { lastX = lastY = NaN; sim.leave?.(); surface.kick(); };
  host.addEventListener('pointermove', move, { passive: true });
  host.addEventListener('pointerdown', down);
  host.addEventListener('pointerleave', leave);
  host.addEventListener('pointercancel', leave);

  const seek = (seconds: number) => {
    lockedTime = Math.max(0, seconds);
    advanceTo(lockedTime);
    if ('seek' in surface && typeof (surface as CpuField).seek === 'function') {
      (surface as CpuField).seek!(lockedTime);
      return;
    }
    (surface.field as (GlyphField & { seek?(s: number): void }) | null)?.seek?.(lockedTime);
    if ('renderSync' in surface) surface.renderSync(lockedTime * 1000);
  };

  return {
    get field() { return surface.field; },
    get canvas() { return surface.canvas; },
    refresh: () => {
      const fixed = fixedTime();
      if (fixed !== undefined) { lockedTime = fixed; seekApplied = -1; }
      else if (lockedTime !== undefined && context.settings().time === undefined && context.settings().frame === undefined) lockedTime = undefined;
      surface.refresh();
    },
    play: () => { lockedTime = fixedTime(); last = 0; surface.play(); },
    pause: () => surface.pause(),
    seek,
    renderFrame(seconds?: number) {
      if (typeof seconds === 'number' && Number.isFinite(seconds)) { seek(seconds); return; }
      if ('renderFrame' in surface && typeof (surface as CpuField).renderFrame === 'function') {
        (surface as CpuField).renderFrame!();
        return;
      }
      if ('renderSync' in surface) surface.renderSync(lockedTime !== undefined ? lockedTime * 1000 : undefined);
    },
    destroy() {
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerdown', down);
      host.removeEventListener('pointerleave', leave);
      host.removeEventListener('pointercancel', leave);
      surface.destroy();
    },
  };
}
