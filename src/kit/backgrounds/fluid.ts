import type { GlyphField, GlyphFieldOptions } from '../../field';
import { resolveDeterministicTime } from '../../field/field-model';
import { FluidField, paintLiquidSource } from '../../surface/fluid-field';
import { clearOf, type BackgroundContext, type BackgroundPreset, type BackgroundRun } from '../background';
import { isDark, mountSurface, resolveColor, type PaintFrame } from '../core';
import { SHADER_PALETTES, singleColorToFiveStops } from '../shader-palettes';
import { mountCpuField, wantsCpuField, type CpuField } from './cpu';
import { applyAccentToRamp, createOverrideCleaner, deterministicOptions, dotCells, markOf, ownsTap, pointerLook } from './gpu';

/** The original Asciify hero ramp. */
const RAMP = ' .:+-=xICA$FY#@';
const CHAR_ASPECT = 0.58;
/** The hero's renderer: contrast 0.1 in asciify-engine's luminance curve. */
const CONTRAST = (259 * (0.1 * 255 + 255)) / (255 * (259 - 0.1 * 255));
const INTERACTIVE = 'button, a, input, select, summary, textarea, label';

/** The hero's character size: at least `size`, larger on very big screens so the glyph count stays bounded. */
const fontFor = (size: number, w: number, h: number) => Math.max(size, Math.sqrt((w * h * CHAR_ASPECT) / 26000));

function mountFluid(context: BackgroundContext): BackgroundRun | null {
  const { host } = context;
  const fixedTime = () => {
    const s = context.settings();
    return resolveDeterministicTime({ time: s.time, frame: s.frame, fps: s.fps ?? 30 });
  };
  let flow = new FluidField(1), flowAspect = 1, lockedTime: number | undefined = fixedTime();
  let time = lockedTime ?? 12, last = 0, left = false;
  let pixels: ImageData | null = null;
  const samples: { x: number; y: number }[] = [];
  const size = (w: number, h: number) => fontFor(context.settings().cellSize, w, h);
  let mountedDark: (() => boolean) | null = null;
  const cleanOverrides = createOverrideCleaner();
  const look = (): GlyphFieldOptions => {
      const s = context.settings();
      const dark = mountedDark ? mountedDark() : isDark(host);
      const surface = s.finish ?? 'plain';
      const shaderChars = surface === 'ascii' || surface === 'hybrid' || surface === 'mercury' || surface === 'prism' || surface === 'foil' || surface === 'silk';
      const rawMark = markOf(s, 'glyph');
      const baseMark = !s.mark && shaderChars && rawMark === 'dot' ? 'glyph' : rawMark;
      const mark = s.dither > 0.05 && !s.mark && !s.charset && surface === 'plain' ? 'bayer' : baseMark;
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
      const defaultBrightness = surface !== 'plain' ? 0 : (0.5 - 128 / 255) * (CONTRAST - 1) - 0.5 / Math.max(1, Array.from(s.charset ?? RAMP).length - 1);
      const defaultContrast = surface !== 'plain' ? 1.05 : CONTRAST;
      return cleanOverrides({
        ...(mark === 'dot'
          ? { mark: 'dot' as const, ...dotCells(s) }
          : {
              mark,
              charset: s.charset ?? RAMP,
              font: '"JetBrains Mono", monospace',
              fontWeight: 400,
              cellSize: size(host.clientWidth || 1, host.clientHeight || 1) / CHAR_ASPECT,
              cellAspect: CHAR_ASPECT,
              glyphScale: 0.9,
              cellFit: 'fill' as const,
            }),
        // The hero's grid: a whole number of 7 x 12.07 px cells stretched to fill the stage, drawn at up to 1.5 device pixels per px (2x in shader finishes).
        maxPixelRatio: surface !== 'plain' ? 2 : 1.5,
        // asciify-engine's contrast 0.1, then its floor onto the ramp, which the field's rounding meets half a step lower.
        // The folds part round a `clear` element, so the hero's copy reads over them.
        clear: clearOf(s, { padding: 8, feather: 0.22, shape: 'ellipse' }),
        color: 'ink', shade: 0, levels: 'none', fit: 'cover', speed: s.speed,
        gamma: s.gamma ?? 1,
        contrast: s.contrast ?? defaultContrast,
        brightness: s.brightness ?? defaultBrightness,
        ...(s.invert !== undefined ? { invert: s.invert } : {}),
        ...(s.saturation !== undefined ? { saturation: s.saturation } : {}),
        ...(s.vignette !== undefined ? { vignette: s.vignette } : {}),
        ...(s.dither > 0 ? { blend: 'on' as const } : {}),
        ...(accentHex ? { highlight: accentHex } : {}),
        ...(s.hoverOptions ? { hoverOptions: s.hoverOptions } : {}),
        ...(s.clickOptions ? { clickOptions: s.clickOptions } : {}),
        ...(s.post ? { post: s.post } : {}),
        ...(s.depth !== undefined ? { depth: s.depth } : {}),
        ...(s.scope !== undefined ? { scope: s.scope } : {}),
        ...(s.sample !== undefined ? { sample: s.sample } : {}),
        ...(s.glyphOrder !== undefined ? { glyphOrder: s.glyphOrder } : {}),
        ...(s.onClick ? { onClick: s.onClick } : {}),
        ...(s.onHover ? { onHover: s.onHover } : {}),
        ...(deterministicOptions(s) as GlyphFieldOptions),
        ramp: ramp ?? [],
        surface,
        ...pointerLook(s, false, s.effects ?? []),
        ...s.look,
      });
    };
  const resolution = (w: number, h: number): [number, number] => {
      const detail = Math.max(192, Math.min(384, Math.ceil(Math.max(w, h * CHAR_ASPECT) / size(w, h)))), aspect = w / h;
      return aspect >= 1 ? [detail, Math.max(1, Math.round(detail / aspect))] : [Math.max(1, Math.round(detail * aspect)), detail];
    };
  const paint = ({ pen, width, height, w, h, now, still }: PaintFrame) => {
      const s = context.settings();
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const fixed = lockedTime ?? fixedTime();
      if (fixed !== undefined) {
        time = fixed;
      } else if (!still) {
        time += dt * s.speed;
      }
      const aspect = w / h;
      if (Math.abs(aspect - flowAspect) > 0.01) { flow = new FluidField(aspect); flowAspect = aspect; }
      if (fixed !== undefined || still || !s.cursor) { flow.clear(); samples.length = 0; }
      else {
        const box = host.getBoundingClientRect();
        if (box.width && box.height) for (const point of samples) flow.move((point.x - box.left) / box.width, (point.y - box.top) / box.height);
        samples.length = 0;
        if (left) { flow.leave(); left = false; }
        flow.step(dt);
      }
      if (!pixels || pixels.width !== width || pixels.height !== height) pixels = pen.createImageData(width, height);
      const data = pixels.data;
      paintLiquidSource(data, width, height, aspect, time, flow);
      // Plain mode tints the source amber for the classic luminance curve; shader finishes pass full-range [0..255] smoothness.
      const opaqueSurface = (s.finish ?? 'plain') !== 'plain';
      for (let i = 0; i < data.length; i += 4) {
        if (opaqueSurface) {
          const v = data[i] < 10 ? 0 : Math.min(255, Math.pow(data[i] / 255, 0.88) * 285);
          data[i] = data[i + 1] = data[i + 2] = v;
        } else {
          const v = data[i] < 10 ? 0 : Math.min(255, data[i] * 1.45);
          data[i] = data[i + 1] = data[i + 2] = 0.299 * v + 0.587 * (v * (185 / 232));
        }
        data[i + 3] = 255;
      }
      pen.putImageData(pixels, 0, 0);
      return fixed === undefined;
    };
  // No hardware graphics: the folds are computed on the CPU already, so they are drawn as characters on a 2D canvas.
  const cpuMode = wantsCpuField(context);
  const surface = cpuMode
    ? mountCpuField({ context, look, graphite: { light: '#8f8d86', dark: '#8f8d86' }, source: { resolution, paint } })
    : mountSurface({
      host, kit: context.kit, layer: 'under', look, resolution, paint,
      ink: dark => context.ink(dark) ?? '#8f8d86',
      reducedMotion: context.reducedMotion,
      onFail: () => context.onFail(),
    });
  if (!surface) return null;
  if (!cpuMode && 'dark' in surface) mountedDark = surface.dark;

  const isInteractive = (event: PointerEvent) => typeof Element !== 'undefined' && event.target instanceof Element && !!event.target.closest(INTERACTIVE);
  const move = (event: PointerEvent) => {
    if (isInteractive(event)) { left = true; surface.kick(); return; }
    const s = context.settings();
    if (s.cursor !== true) return;
    samples.push({ x: event.clientX, y: event.clientY });
    if (samples.length > 6) samples.shift();
    surface.kick();
  };
  const down = (event: PointerEvent) => {
    const s = context.settings();
    if (event.button !== 0 || s.tap === false || isInteractive(event)) return;
    if (s.tap === 'ring' && !ownsTap(s) && s.cursor !== false) {
      const box = surface.canvas.getBoundingClientRect();
      const strength = typeof s.clickOptions?.strength === 'number' && Number.isFinite(s.clickOptions.strength) ? Math.max(0, s.clickOptions.strength) : 1;
      surface.field?.pulse({ x: event.clientX - box.left, y: event.clientY - box.top, strength });
      return;
    }
    if (!ownsTap(s) && s.cursor !== false) {
      samples.push({ x: event.clientX, y: event.clientY });
      if (samples.length > 6) samples.shift();
      surface.kick();
    }
  };
  const leave = () => { left = true; surface.kick(); };
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerdown', down);
  host.addEventListener('pointerleave', leave);
  host.addEventListener('pointercancel', leave);

  const seek = (seconds: number) => {
    lockedTime = Math.max(0, seconds);
    time = lockedTime;
    flow.clear();
    samples.length = 0;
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
      if (fixed !== undefined) { lockedTime = fixed; time = fixed; }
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

/** Flowing folds with a soft wake behind the cursor: the original Asciify hero, driven through the GPU field. */
export const fluid: BackgroundPreset = {
  id: 'fluid', name: 'Fluid', description: 'Flowing folds with a soft wake behind the cursor. The original Asciify hero.', cellSize: 7, speed: 1, cursor: true, opacity: 0.7,
  mount: mountFluid,
};
