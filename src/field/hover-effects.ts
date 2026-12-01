import { defineFieldEffect, type FieldEffect } from './field-effects';

/**
 * Ready-made pointer responses written as field effects, beside the built-in `fluid`, `lantern` and `trail`. Each call makes
 * an effect of its own, with live `params` to tune or tween. They are also the worked examples for writing your own.
 */

/** A gravity well under the pointer: the picture bends round a dark core with a bright rim, as light does round a black hole. */
export function gravityHover(params: { radius?: number; strength?: number } = {}): FieldEffect<{ radius: number; strength: number }> {
  return defineFieldEffect({
    name: 'hover-gravity',
    params: { radius: params.radius ?? 0.16, strength: params.strength ?? 1 },
    displace: `
      vec2 away = (uv - pointer) * vec2(aspect, 1.);
      float r = length(away) + 1e-4, R = params.radius;
      // Light passing the well is pulled in, so each cell shows what lies nearer the pointer.
      at -= (away / r) / vec2(aspect, 1.) * R * .55 * params.strength * pointerOn * (R * R) / (r * r + R * R * .3);
    `,
    shade: `
      float r = length((uv - pointer) * vec2(aspect, 1.)), R = params.radius;
      float core = (1. - smoothstep(R * .3, R * .42, r)) * pointerOn;
      float rim = exp(-pow((r - R * .47) / (R * .085), 2.)) * pointerOn * params.strength;
      tone = max(tone * (1. - core), rim * .9);
    `,
  });
}

/** Rings that travel out from the pointer and fade, lifting the characters as they pass. */
export function rippleHover(params: { radius?: number; strength?: number; speed?: number } = {}): FieldEffect<{ radius: number; strength: number; speed: number }> {
  return defineFieldEffect({
    name: 'hover-ripple',
    params: { radius: params.radius ?? 0.28, strength: params.strength ?? 0.7, speed: params.speed ?? 5 },
    animate: true,
    displace: `
      vec2 away = (uv - pointer) * vec2(aspect, 1.);
      float r = length(away) + 1e-4;
      float wave = sin(r * 52. - time * params.speed) * exp(-r / params.radius * 2.2) * pointerOn * motion;
      at += (away / r) / vec2(aspect, 1.) * wave * .012 * params.strength;
    `,
    shade: `
      float r = length((uv - pointer) * vec2(aspect, 1.));
      float wave = sin(r * 52. - time * params.speed) * exp(-r / params.radius * 2.2) * pointerOn;
      tone = clamp(tone + wave * .45 * params.strength, 0., 1.);
    `,
  });
}

/** The characters near the pointer shuffle to other characters and flicker, like type coming loose. */
export function scatterHover(params: { radius?: number; strength?: number; steps?: number } = {}): FieldEffect<{ radius: number; strength: number; steps: number }> {
  return defineFieldEffect({
    name: 'hover-scatter',
    params: { radius: params.radius ?? 0.2, strength: params.strength ?? 1, steps: params.steps ?? 5 },
    animate: true,
    shade: `
      float r = length((uv - pointer) * vec2(aspect, 1.));
      float k = smoothstep(params.radius, 0., r) * pointerOn * params.strength;
      float roll = hash(cell + floor(time * 14.) * motion);
      glyph += floor((roll - .5) * 2. * params.steps * k + .5);
      tone = clamp(tone + k * (.18 + .3 * roll), 0., 1.);
    `,
  });
}

/** The ready-made hover effects by name, for a `cursor` set from data. */
export const FIELD_HOVER_EFFECTS = { gravity: gravityHover, ripple: rippleHover, scatter: scatterHover } as const;
export type FieldHoverEffectName = keyof typeof FIELD_HOVER_EFFECTS;
