import { applyEffectOverrides, defineFieldEffect, isFieldEffect, type FieldEffect, type FieldEffectParams, type FieldEffectSpec } from './field-effects';
import { parseFieldColor } from './field-model';

export { isFieldEffect, applyEffectOverrides };

/**
 * Shared tuning parameters for ANY hover — built-in (`fluid`, `lantern`, `trail`, `loupe`, `reveal`, `liquid-glass`,
 * `gold-burnish`, `studio-light`, `silk-fold`, `gravity`, `ripple`, `scatter`) or custom (`defineHover`).
 * Keys not used by the active hover are safely ignored.
 */
export interface HoverOptions {
  /** Radius of influence as a fraction of field height (e.g. `0.22`). */
  radius?: number;
  /** Effect intensity multiplier (e.g. `0.8`–`1.5`). */
  strength?: number;
  /** Motion / oscillation speed (e.g. for `ripple` or custom animated hovers). */
  speed?: number;
  /** Tail linger time in seconds (e.g. `lantern`, `loupe`, `reveal`). */
  trail?: number;
  /** Pointer follow responsiveness (e.g. `lantern`, `loupe`, `reveal`). */
  follow?: number;
  /** Colour tint mix 0–1 (e.g. `liquid-glass`, `gold-burnish`, `silk-fold`). */
  tint?: number;
  /** Chromatic dispersion strength (e.g. `liquid-glass`, `chromatic`). */
  dispersion?: number;
  /** Surface relief normal strength (e.g. `gold-burnish`, `studio-light`). */
  relief?: number;
  /** Fold frequency / density (e.g. `silk-fold`). */
  folds?: number;
  /** Character shuffle span (e.g. `scatter`, `scramble`). */
  steps?: number;
  /** Light elevation height (e.g. `studio-light`, `relight`). */
  height?: number;
  /** Fluid brush push force (when `hover: 'fluid'`). */
  force?: number;
  /** Fluid velocity decay per second (when `hover: 'fluid'`). */
  dissipation?: number;
  /** Fluid refraction amount (when `hover: 'fluid'`). */
  refraction?: number;
  /** Fluid wake highlight lift (when `hover: 'fluid'`). */
  glow?: number;
  /** Fluid simulation grid resolution (when `hover: 'fluid'`). */
  resolution?: number;
  /** Fluid vorticity curl (when `hover: 'fluid'`). */
  curl?: number;
  /** Any additional numeric parameter defined on a custom `defineHover` effect. */
  [key: string]: number | undefined;
}

/**
 * Shared tuning parameters for ANY click / tap response — built-in (`surface`, `ring`, `depth`, `liquid-glass`,
 * `gold-bloom`, `ink-drop`, `silk-sweep`, `glyph-decode`) or custom (`defineClick`).
 * Keys not used by the active click response are safely ignored.
 */
export interface ClickOptions {
  /** Wavefront propagation speed (field heights per second). */
  speed?: number;
  /** Wavefront crest width (fraction of field height). */
  width?: number;
  /** Click intensity multiplier. */
  strength?: number;
  /** Colour tint mix 0–1. */
  tint?: number;
  /** 3D depth-cliff wrapping factor (for depth-aware clicks). */
  depthBend?: number;
  /** Maximum blot / bloom radius (e.g. `ink-drop`). */
  size?: number;
  /** Lifetime in seconds (e.g. `ink-drop`). */
  life?: number;
  /** Character scramble span (e.g. `glyph-decode`). */
  steps?: number;
  /** Exponential fade decay rate. */
  decay?: number;
  /** Any additional numeric parameter defined on a custom `defineClick` effect. */
  [key: string]: number | undefined;
}

/** A reusable custom hover built with `defineHover()`. Works directly on `hover:` (and `cursor:`) everywhere. */
export interface CustomHover<P extends FieldEffectParams = FieldEffectParams> extends FieldEffect<P> {
  readonly kind: 'hover';
  /** Returns a cloned hover with merged default parameters, leaving the original unchanged. */
  with(overrides: Partial<P>): CustomHover<P>;
}

/** A reusable custom click / tap response built with `defineClick()`. Works directly on `click:` (and `tap:`) everywhere. */
export interface CustomClick<P extends FieldEffectParams = FieldEffectParams> extends FieldEffect<P> {
  readonly kind: 'click';
  /** Returns a cloned click response with merged default parameters, leaving the original unchanged. */
  with(overrides: Partial<P>): CustomClick<P>;
}

/** Declarative zero-GLSL hover modes for `defineHover({ name, mode, ... })`. */
export type CustomHoverMode =
  | 'glow'
  | 'lens'
  | 'magnet'
  | 'repel'
  | 'vortex'
  | 'ripple'
  | 'scramble'
  | 'chromatic'
  | 'relight'
  | 'burnish'
  | 'ink';

export interface CustomHoverModeSpec {
  /** Name for diagnostics and devtools (letters, digits, dashes). */
  name: string;
  /** Built-in creative hover archetype — compiled directly to WebGL2 GLSL with zero boilerplate. */
  mode: CustomHoverMode;
  /** Radius of influence as a fraction of field height. Default `0.22`. */
  radius?: number;
  /** Effect strength. Default `0.9`. */
  strength?: number;
  /** Animation speed (used by `ripple`, `vortex`, `scramble`). Default `4`. */
  speed?: number;
  /** Optional tint colour as CSS hex (e.g. `'#d4ff00'`). */
  color?: string;
  /** Colour mix strength 0–1. Default `color ? 0.65 : 0`. */
  tint?: number;
  /** Edge falloff sharpness (0.5–4). Default `2`. */
  falloff?: number;
  /** Twist angle / swirl amount (for `vortex`). Default `1.4`. */
  swirl?: number;
  /** Chromatic RGB split (for `chromatic` / `lens`). Default `0.45`. */
  dispersion?: number;
  /** Character shuffle steps (for `scramble`). Default `6`. */
  steps?: number;
  /** Surface relief strength (for `relight` / `burnish`). Default `0.75`. */
  relief?: number;
  /** Virtual light height (for `relight`). Default `0.48`. */
  height?: number;
  /** Enable on-device 3D depth, normal, and subject guidance (`SpatialUNetV2`). Automatically on for `relight` and `burnish`. */
  depth?: boolean;
}

export type CustomHoverSpec<P extends FieldEffectParams = FieldEffectParams> =
  | CustomHoverModeSpec
  | FieldEffectSpec<P>;

/** Declarative zero-GLSL click / tap modes for `defineClick({ name, mode, ... })`. */
export type CustomClickMode =
  | 'ring'
  | 'shockwave'
  | 'bloom'
  | 'ink'
  | 'decode'
  | 'ripple'
  | 'flash'
  | 'vortex'
  | 'prism';

export interface CustomClickModeSpec {
  /** Name for diagnostics and devtools (letters, digits, dashes). */
  name: string;
  /** Built-in creative click archetype — compiled directly to WebGL2 GLSL with zero boilerplate. */
  mode: CustomClickMode;
  /** Propagation speed in field heights per second. Default `0.65`. */
  speed?: number;
  /** Crest width as a fraction of field height. Default `0.06`. */
  width?: number;
  /** Click effect strength. Default `0.95`. */
  strength?: number;
  /** Exponential decay rate. Default `1.2`. */
  decay?: number;
  /** Optional tint colour as CSS hex (e.g. `'#ff6a3d'`). */
  color?: string;
  /** Colour mix strength 0–1. Default `color ? 0.72 : 0`. */
  tint?: number;
  /** Character scramble steps (for `decode`). Default `8`. */
  steps?: number;
  /** 3D depth-cliff wrapping factor (> 0 auto-enables `SpatialUNetV2` depth). Default `0`. */
  depthBend?: number;
  /** Maximum radius (for `ink`). Default `0.35`. */
  size?: number;
  /** Lifetime in seconds (for `ink`). Default `2.8`. */
  life?: number;
  /** Enable on-device 3D depth guidance (`SpatialUNetV2`). */
  depth?: boolean;
}

/**
 * Ergonomic per-click GLSL authoring: write the body for a single click without managing the 4-click loop.
 * Available locals inside `onClick` and `onDisplace`:
 * - `clickPos` (`vec2`): press position in 0–1 field UV
 * - `clickAge` (`float`): seconds since the press
 * - `clickStrength` (`float`): press strength (usually 1.0)
 * - `clickDelta` (`vec2`): aspect-corrected vector from click to cell `(uv - clickPos) * vec2(aspect, 1.)`
 * - `clickDist` (`float`): Euclidean distance from click in field heights
 * - `clickDir` (`vec2`): unit direction vector away from click
 * - `clickFade` (`float`): smooth exponential decay `clickStrength * exp(-clickAge * 1.2)`
 * - `clickDepth` (`vec4`): `depthAt(clickPos)` when `depth: true`
 */
export interface CustomClickCallbackSpec<P extends FieldEffectParams = FieldEffectParams> {
  name: string;
  params?: P;
  /** Per-click displacement GLSL (may write `at`). Runs inside the automatic 4-click loop. */
  onDisplace?: string;
  /** Per-click shading GLSL (may write `tone`, `glyph`, `ink`, `inkAmount`). Runs inside the automatic 4-click loop. */
  onClick?: string;
  animate?: boolean;
  depth?: boolean;
}

export type CustomClickSpec<P extends FieldEffectParams = FieldEffectParams> =
  | CustomClickModeSpec
  | CustomClickCallbackSpec<P>
  | FieldEffectSpec<P>;

/** Type guard: true for effects built with `defineHover()`. */
export function isCustomHover(value: unknown): value is CustomHover {
  return isFieldEffect(value) && (value as CustomHover).kind === 'hover';
}

/** Type guard: true for effects built with `defineClick()` / `defineTap()`. */
export function isCustomClick(value: unknown): value is CustomClick {
  return isFieldEffect(value) && (value as CustomClick).kind === 'click';
}

/** Friendly alias for `defineFieldEffect`: author any custom GPU effect with GLSL `displace` and/or `shade`. */
export const defineEffect = defineFieldEffect;

const vec3Of = (hex: string | undefined, fallback: [number, number, number]): string => {
  const [r, g, b] = hex ? parseFieldColor(hex) : fallback;
  return `vec3(${r.toFixed(4)},${g.toFixed(4)},${b.toFixed(4)})`;
};

const wrapCustom = <K extends 'hover' | 'click', P extends FieldEffectParams>(kind: K, spec: FieldEffectSpec<P>): K extends 'hover' ? CustomHover<P> : CustomClick<P> => {
  const base = defineFieldEffect(spec);
  const tagged = Object.assign(base, {
    kind,
    with(overrides: Partial<P>) {
      const merged: FieldEffectParams = { ...base.params };
      if (overrides) {
        for (const [k, v] of Object.entries(overrides)) {
          if (typeof v === 'number' && Number.isFinite(v) && k in merged) merged[k] = v;
        }
      }
      return wrapCustom(kind, { ...spec, params: merged as P });
    },
  });
  return tagged as unknown as (K extends 'hover' ? CustomHover<P> : CustomClick<P>);
};

const RELIEF_GLSL = `
  vec2 _e = cellUv * 1.25;
  const vec3 _Y = vec3(.2126, .7152, .0722);
  float _hl = dot(sourceBlur(uv - vec2(_e.x, 0.), 1.), _Y), _hr = dot(sourceBlur(uv + vec2(_e.x, 0.), 1.), _Y);
  float _hu = dot(sourceBlur(uv - vec2(0., _e.y), 1.), _Y), _hd = dot(sourceBlur(uv + vec2(0., _e.y), 1.), _Y);
  vec3 _n = normalize(vec3((_hl - _hr) * 2.6 * params.relief + normal.x * .9, (_hu - _hd) * 2.6 * params.relief + normal.y * .9, 1.));`;

function buildHoverModeSpec(spec: CustomHoverModeSpec): FieldEffectSpec {
  const radius = spec.radius ?? 0.22;
  const strength = spec.strength ?? 0.9;
  const speed = spec.speed ?? 4;
  const falloff = spec.falloff ?? 2;
  const tint = spec.tint ?? (spec.color ? 0.65 : 0);
  const col = vec3Of(spec.color, [1, 0.95, 0.85]);
  const tintLine = tint > 0 || spec.color
    ? `ink = ${col}; inkAmount = clamp(k * params.tint, 0., 1.);`
    : '';

  switch (spec.mode) {
    case 'glow':
      return {
        name: spec.name,
        params: { radius, strength, tint, falloff },
        depth: !!spec.depth,
        shade: `
          float r = length((uv - pointer) * vec2(aspect, 1.)) / max(params.radius, 1e-3);
          float k = exp(-pow(r, params.falloff)) * pointerOn;
          tone = clamp(tone + k * .65 * params.strength, 0., 1.);
          ${tintLine}
        `,
      };
    case 'lens':
      return {
        name: spec.name,
        params: { radius, strength, dispersion: spec.dispersion ?? 0.35, tint: spec.tint ?? 0.3 },
        depth: !!spec.depth,
        displace: `
          vec2 d = (uv - pointer) * vec2(aspect, 1.);
          float r = length(d) / max(params.radius, 1e-3);
          float dome = sqrt(max(0., 1. - r * r));
          at -= (uv - pointer) * (1. - smoothstep(0., 1., r)) * (.25 + .35 * dome) * params.strength * pointerOn;
        `,
        shade: `
          vec2 d = (uv - pointer) * vec2(aspect, 1.);
          float r = length(d) / max(params.radius, 1e-3);
          float rim = exp(-pow((r - .92) / .09, 2.)) * pointerOn;
          float inside = (1. - smoothstep(.85, 1., r)) * pointerOn;
          float off = params.dispersion * .045;
          vec2 rad = uv - pointer;
          vec3 split = vec3(source(uv + rad * off).r, source(uv).g, source(uv - rad * off).b);
          tone = clamp(tone * (1. + .22 * inside) + rim * .65 * params.strength, 0., 1.);
          ink = ${spec.color ? col : 'mix(split * 1.25, vec3(1.), .35)'};
          inkAmount = clamp((rim + inside * .2) * params.tint * 1.4, 0., 1.);
        `,
      };
    case 'magnet':
      return {
        name: spec.name,
        params: { radius, strength, tint, falloff },
        depth: !!spec.depth,
        displace: `
          vec2 d = (uv - pointer) * vec2(aspect, 1.);
          float dist = length(d) + 1e-4, R = max(params.radius, 1e-3);
          float k = exp(-pow(dist / R, params.falloff)) * pointerOn;
          at -= (d / dist) / vec2(aspect, 1.) * R * .42 * params.strength * k;
        `,
        shade: `
          float r = length((uv - pointer) * vec2(aspect, 1.)) / max(params.radius, 1e-3);
          float k = exp(-pow(r, params.falloff)) * pointerOn;
          tone = clamp(tone + k * .35 * params.strength, 0., 1.);
          ${tintLine}
        `,
      };
    case 'repel':
      return {
        name: spec.name,
        params: { radius, strength, tint, falloff },
        depth: !!spec.depth,
        displace: `
          vec2 d = (uv - pointer) * vec2(aspect, 1.);
          float dist = length(d) + 1e-4, R = max(params.radius, 1e-3);
          float k = exp(-pow(dist / R, params.falloff)) * pointerOn;
          at += (d / dist) / vec2(aspect, 1.) * R * .45 * params.strength * k;
        `,
        shade: `
          float r = length((uv - pointer) * vec2(aspect, 1.)) / max(params.radius, 1e-3);
          float k = exp(-pow(r, params.falloff)) * pointerOn;
          float rim = exp(-pow((r - .85) / .22, 2.)) * pointerOn;
          tone = clamp(tone * (1. - k * .55 * params.strength) + rim * .35 * params.strength, 0., 1.);
          ${tintLine}
        `,
      };
    case 'vortex':
      return {
        name: spec.name,
        params: { radius, strength, swirl: spec.swirl ?? 1.4, speed, tint },
        animate: true,
        depth: !!spec.depth,
        displace: `
          vec2 d = (uv - pointer) * vec2(aspect, 1.);
          float r = length(d) / max(params.radius, 1e-3);
          float k = exp(-r * r * 1.8) * pointerOn;
          float ang = params.swirl * params.strength * k * (1. + .15 * sin(time * params.speed * motion));
          float c = cos(ang), s = sin(ang);
          vec2 rot = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
          at = pointer + rot / vec2(aspect, 1.);
        `,
        shade: `
          float r = length((uv - pointer) * vec2(aspect, 1.)) / max(params.radius, 1e-3);
          float k = exp(-r * r * 1.8) * pointerOn;
          tone = clamp(tone + k * .32 * params.strength, 0., 1.);
          ${tintLine}
        `,
      };
    case 'ripple':
      return {
        name: spec.name,
        params: { radius, strength, speed, tint },
        animate: true,
        depth: !!spec.depth,
        displace: `
          vec2 d = (uv - pointer) * vec2(aspect, 1.);
          float dist = length(d) + 1e-4;
          float wave = sin(dist * 48. - time * params.speed) * exp(-dist / max(params.radius, 1e-3) * 2.1) * pointerOn * motion;
          at += (d / dist) / vec2(aspect, 1.) * wave * .014 * params.strength;
        `,
        shade: `
          float dist = length((uv - pointer) * vec2(aspect, 1.));
          float k = exp(-dist / max(params.radius, 1e-3) * 2.1) * pointerOn;
          float wave = sin(dist * 48. - time * params.speed) * k;
          tone = clamp(tone + wave * .45 * params.strength, 0., 1.);
          ${tintLine}
        `,
      };
    case 'scramble':
      return {
        name: spec.name,
        params: { radius, strength, steps: spec.steps ?? 6, speed: spec.speed ?? 14, tint },
        animate: true,
        depth: !!spec.depth,
        shade: `
          float r = length((uv - pointer) * vec2(aspect, 1.));
          float k = smoothstep(params.radius, 0., r) * pointerOn * params.strength;
          float roll = hash(cell + floor(time * params.speed) * motion);
          glyph += floor((roll - .5) * 2. * params.steps * k + .5);
          tone = clamp(tone + k * (.18 + .32 * roll), 0., 1.);
          ${tintLine}
        `,
      };
    case 'chromatic':
      return {
        name: spec.name,
        params: { radius, strength, dispersion: spec.dispersion ?? 0.55, tint: spec.tint ?? 0.85 },
        depth: !!spec.depth,
        shade: `
          vec2 d = (uv - pointer) * vec2(aspect, 1.);
          float r = length(d) / max(params.radius, 1e-3);
          float k = exp(-r * r * 1.5) * pointerOn * params.strength;
          vec2 off = (uv - pointer) * params.dispersion * .08 * k;
          vec3 split = vec3(source(uv + off).r, source(uv).g, source(uv - off).b);
          vec3 prism = .5 + .5 * cos(r * 4.5 + vec3(0., 2.094, 4.188));
          tone = clamp(tone + k * .28, 0., 1.);
          ink = mix(split * 1.3, prism, .38);
          inkAmount = clamp(k * params.tint, 0., 1.);
        `,
      };
    case 'relight':
      return {
        name: spec.name,
        params: { radius: spec.radius ?? 0.36, strength, relief: spec.relief ?? 0.75, height: spec.height ?? 0.48, tint },
        depth: spec.depth ?? true,
        shade: `${RELIEF_GLSL}
          vec3 L = normalize(vec3((pointer - uv) * vec2(aspect, 1.), params.height));
          float diff = max(0., dot(_n, L)), spec = pow(max(0., dot(_n, normalize(L + vec3(0., 0., 1.)))), 36.);
          float k = smoothstep(params.radius * 1.5, 0., length((uv - pointer) * vec2(aspect, 1.))) * pointerOn * params.strength;
          tone = clamp(mix(tone, tone * (.28 + 1.25 * diff) + spec * .9, k), 0., 1.);
          ${tintLine}
        `,
      };
    case 'burnish':
      return {
        name: spec.name,
        params: { radius: spec.radius ?? 0.25, strength, relief: spec.relief ?? 0.75, tint: spec.tint ?? 0.65 },
        depth: spec.depth ?? true,
        shade: `${RELIEF_GLSL}
          vec3 L = normalize(vec3((pointer - uv) * vec2(aspect, 1.), .3));
          float diff = max(0., dot(_n, L)), spec = pow(max(0., dot(_n, normalize(L + vec3(0., 0., 1.)))), 16.);
          float brush = .74 + .26 * noise(vec2(uv.y * 480., uv.x * 10.));
          float k = exp(-pow(length((uv - pointer) * vec2(aspect, 1.)) / max(params.radius, 1e-3), 2.)) * pointerOn * params.strength;
          tone = clamp(tone * (1. + .3 * k) + k * (spec * 1.25 * brush + (diff - .5) * .4), 0., 1.);
          ink = mix(${col}, vec3(1., .96, .88), clamp(spec * 1.3, 0., 1.));
          inkAmount = clamp(k * params.tint * (.7 + .5 * spec), 0., 1.);
        `,
      };
    case 'ink':
      return {
        name: spec.name,
        params: { radius, strength, tint: spec.tint ?? 0.78, falloff },
        depth: !!spec.depth,
        shade: `
          float dist = length((uv - pointer) * vec2(aspect, 1.));
          float grain = 1. + (fbm(uv * 12. + pointer * 9.) - .5) * .45;
          float k = smoothstep(params.radius * grain, params.radius * grain * .2, dist) * pointerOn;
          tone = clamp(mix(tone, max(tone, .88), k * params.strength), 0., 1.);
          glyph += floor(k * 2. * params.strength + .5);
          ink = ${vec3Of(spec.color, [0.12, 0.24, 0.82])};
          inkAmount = clamp(k * params.tint, 0., 1.);
        `,
      };
  }
}

const wrapClickLoop = (body: string, withDepth: boolean) => `
  for (int _ci = 0; _ci < 4; _ci++) {
    vec4 _ct = tapAt(_ci);
    if (_ct.w <= 0.) continue;
    vec2 clickPos = _ct.xy;
    float clickAge = _ct.z;
    float clickStrength = _ct.w;
    vec2 clickDelta = (uv - clickPos) * vec2(aspect, 1.);
    float clickDist = length(clickDelta) + 1e-4;
    vec2 clickDir = clickDelta / clickDist;
    float clickFade = clickStrength * exp(-clickAge * 1.2);
    ${withDepth ? 'vec4 clickDepth = depthAt(clickPos);' : ''}
    ${body}
  }`;

function buildClickModeSpec(spec: CustomClickModeSpec): FieldEffectSpec {
  const speed = spec.speed ?? 0.65;
  const width = spec.width ?? 0.06;
  const strength = spec.strength ?? 0.95;
  const decay = spec.decay ?? 1.2;
  const depthBend = spec.depthBend ?? 0;
  const useDepth = !!(spec.depth || depthBend > 0);
  const tint = spec.tint ?? (spec.color ? 0.72 : 0);
  const col = vec3Of(spec.color, [1, 0.9, 0.65]);
  const geoLine = useDepth
    ? 'vec4 _td = depthAt(_ct.xy); float _geo = _r + abs(depth - _td.r) * params.depthBend * .35 + abs(subject - _td.a) * .1;'
    : 'float _geo = _r;';
  const loopHead = (body: string) => `
    for (int _ci = 0; _ci < 4; _ci++) {
      vec4 _ct = tapAt(_ci);
      if (_ct.w <= 0.) continue;
      vec2 _d = (uv - _ct.xy) * vec2(aspect, 1.);
      float _r = length(_d) + 1e-4;
      ${geoLine}
      ${body}
    }`;

  switch (spec.mode) {
    case 'ring':
      return {
        name: spec.name,
        params: { speed, width, strength, decay, tint, ...(useDepth ? { depthBend } : {}) },
        depth: useDepth,
        shade: `
          float _acc = 0.;${loopHead(`
            float _x = (_geo - _ct.z * params.speed) / max(params.width, 1e-3);
            _acc += exp(-_x * _x) * _ct.w * exp(-_ct.z * params.decay);`)}
          tone = clamp(tone + _acc * .85 * params.strength, 0., 1.);
          ${tint > 0 || spec.color ? `ink = ${col}; inkAmount = clamp(_acc * params.tint, 0., 1.);` : ''}
        `,
      };
    case 'shockwave':
      return {
        name: spec.name,
        params: { speed: spec.speed ?? 0.9, width: spec.width ?? 0.055, strength, decay, tint, ...(useDepth ? { depthBend } : {}) },
        depth: useDepth,
        displace: loopHead(`
          float _x = (_geo - _ct.z * params.speed) / max(params.width, 1e-3);
          float _w = -_x * exp(-_x * _x) * _ct.w * exp(-_ct.z * params.decay);
          at += (_d / _r) / vec2(aspect, 1.) * _w * params.width * .9 * params.strength * motion;`),
        shade: `
          float _acc = 0.;${loopHead(`
            float _x = (_geo - _ct.z * params.speed) / max(params.width, 1e-3);
            _acc += exp(-_x * _x) * _ct.w * exp(-_ct.z * params.decay);`)}
          tone = clamp(tone + _acc * .9 * params.strength, 0., 1.);
          ${tint > 0 || spec.color ? `ink = ${col}; inkAmount = clamp(_acc * params.tint * 1.2, 0., 1.);` : ''}
        `,
      };
    case 'bloom':
      return {
        name: spec.name,
        params: { speed: spec.speed ?? 0.5, width: spec.width ?? 0.05, strength, decay, tint: spec.tint ?? 0.85, ...(useDepth ? { depthBend } : {}) },
        depth: useDepth,
        shade: `
          float _bloom = 0., _crest = 0.;${loopHead(`
            float _front = _ct.z * params.speed, _fade = _ct.w * exp(-_ct.z * params.decay);
            float _c = exp(-pow((_geo - _front) / max(params.width, 1e-3), 2.)) * _fade;
            _crest += _c;
            _bloom += _c + smoothstep(_front, _front - params.width * 4., _geo) * exp(-_ct.z * (params.decay + .8)) * _ct.w * .38;`)}
          tone = clamp(tone * (1. + _bloom * .55) + _bloom * .85 * params.strength, 0., 1.);
          glyph += floor(_crest * 2. + .5);
          ink = mix(${col}, vec3(1.), clamp(_crest * .65, 0., 1.));
          inkAmount = clamp(_bloom * params.tint * 1.35, 0., 1.);
        `,
      };
    case 'ink':
      return {
        name: spec.name,
        params: { size: spec.size ?? 0.35, life: spec.life ?? 2.8, strength, tint: spec.tint ?? 0.65 },
        depth: useDepth,
        shade: `
          float _blot = 0., _edge = 0.;${loopHead(`
            float _grow = params.size * (1. - exp(-_ct.z * 2.6));
            float _rag = _grow * (1. + (fbm(uv * 11. + _ct.xy * 17.) - .5) * .55);
            float _fade = _ct.w * exp(-pow(_ct.z / max(params.life, .1), 2.));
            _blot = max(_blot, smoothstep(_rag, _rag - .025, _r) * _fade);
            _edge = max(_edge, exp(-pow((_r - _rag) / .013, 2.)) * _fade);`)}
          tone = clamp(mix(tone, max(tone, .9), _blot * params.strength) + _edge * .25, 0., 1.);
          glyph += floor(_blot * 2. + .5);
          ink = ${vec3Of(spec.color, [0.1, 0.2, 0.78])};
          inkAmount = clamp(max(_blot, _edge) * params.tint, 0., 1.);
        `,
      };
    case 'decode':
      return {
        name: spec.name,
        params: { speed: spec.speed ?? 0.42, width: spec.width ?? 0.06, strength, steps: spec.steps ?? 8, decay, tint },
        depth: useDepth,
        shade: `
          float _ring = 0.;${loopHead(`
            float _x = (_geo - _ct.z * params.speed) / max(params.width, 1e-3);
            _ring += exp(-_x * _x * (_x > 0. ? 3. : .6)) * _ct.w * exp(-_ct.z * params.decay);`)}
          float _roll = hash(cell + floor(time * 22.) * motion);
          glyph += floor((_roll - .5) * 2. * params.steps * clamp(_ring, 0., 1.) * params.strength + .5);
          tone = clamp(tone + _ring * (.25 + .55 * _roll) * params.strength, 0., 1.);
          ${tint > 0 || spec.color ? `ink = ${col}; inkAmount = clamp(_ring * params.tint, 0., 1.);` : ''}
        `,
      };
    case 'ripple':
      return {
        name: spec.name,
        params: { speed: spec.speed ?? 0.75, width: spec.width ?? 0.14, strength, decay, tint },
        depth: useDepth,
        displace: loopHead(`
          float _front = _ct.z * params.speed;
          float _env = exp(-pow((_r - _front) / max(params.width, 1e-3), 2.)) * _ct.w * exp(-_ct.z * params.decay);
          float _w = sin((_r - _front) * 46.) * _env;
          at += (_d / _r) / vec2(aspect, 1.) * _w * .018 * params.strength * motion;`),
        shade: `
          float _acc = 0.;${loopHead(`
            float _front = _ct.z * params.speed;
            float _env = exp(-pow((_r - _front) / max(params.width, 1e-3), 2.)) * _ct.w * exp(-_ct.z * params.decay);
            _acc += cos((_r - _front) * 46.) * _env;`)}
          tone = clamp(tone + _acc * .55 * params.strength, 0., 1.);
          ${tint > 0 || spec.color ? `ink = ${col}; inkAmount = clamp(abs(_acc) * params.tint, 0., 1.);` : ''}
        `,
      };
    case 'flash':
      return {
        name: spec.name,
        params: { size: spec.size ?? 0.34, strength, decay: spec.decay ?? 2.4, tint: spec.tint ?? (spec.color ? 0.8 : 0.35) },
        depth: useDepth,
        shade: `
          float _fl = 0.;${loopHead(`
            float _g = exp(-(_r * _r) / max(params.size * params.size, 1e-4));
            _fl += _g * _ct.w * exp(-_ct.z * params.decay);`)}
          tone = clamp(tone + _fl * params.strength, 0., 1.);
          ink = ${vec3Of(spec.color, [1, 1, 1])};
          inkAmount = clamp(_fl * params.tint, 0., 1.);
        `,
      };
    case 'vortex':
      return {
        name: spec.name,
        params: { speed: spec.speed ?? 0.6, width: spec.width ?? 0.14, strength, decay, tint },
        depth: useDepth,
        displace: loopHead(`
          float _front = _ct.z * params.speed;
          float _env = exp(-pow((_r - _front) / max(params.width, 1e-3), 2.)) * _ct.w * exp(-_ct.z * params.decay);
          float _ang = _env * 1.4 * params.strength * motion;
          float _c = cos(_ang), _s = sin(_ang);
          vec2 _rot = vec2(_d.x * _c - _d.y * _s, _d.x * _s + _d.y * _c);
          at += (_rot - _d) / vec2(aspect, 1.);`),
        shade: `
          float _acc = 0.;${loopHead(`
            float _front = _ct.z * params.speed;
            _acc += exp(-pow((_r - _front) / max(params.width, 1e-3), 2.)) * _ct.w * exp(-_ct.z * params.decay);`)}
          tone = clamp(tone + _acc * .65 * params.strength, 0., 1.);
          ${tint > 0 || spec.color ? `ink = ${col}; inkAmount = clamp(_acc * params.tint, 0., 1.);` : ''}
        `,
      };
    case 'prism':
      return {
        name: spec.name,
        params: { speed: spec.speed ?? 0.9, width: spec.width ?? 0.055, strength, decay, tint: spec.tint ?? 0.8 },
        depth: useDepth,
        displace: loopHead(`
          float _x = (_geo - _ct.z * params.speed) / max(params.width, 1e-3);
          float _w = -_x * exp(-_x * _x) * _ct.w * exp(-_ct.z * params.decay);
          at += (_d / _r) / vec2(aspect, 1.) * _w * params.width * .75 * params.strength * motion;`),
        shade: `
          float _crest = 0., _phase = 0.;${loopHead(`
            float _x = (_geo - _ct.z * params.speed) / max(params.width, 1e-3);
            float _c = exp(-_x * _x) * _ct.w * exp(-_ct.z * params.decay);
            _crest += _c; _phase += _x * _c;`)}
          vec3 _spec = .5 + .5 * cos(_phase / max(_crest, 1e-3) * 2.2 + vec3(0., 2.094, 4.188));
          tone = clamp(tone + _crest * .9 * params.strength, 0., 1.);
          ink = mix(_spec, vec3(1.), clamp(_crest * .35, 0., 1.));
          inkAmount = clamp(_crest * params.tint * 1.4, 0., 1.);
        `,
      };
  }
}

/**
 * Defines a reusable custom pointer hover that works identically on `mountGlyphField()`, `background()`,
 * `defineBackground()`, and `<AsciiBackground />` / `<AsciiField />` via `hover: myHover`.
 *
 * Supports **zero-GLSL declarative modes** (`mode: 'glow' | 'lens' | 'magnet' | 'repel' | 'vortex' | 'ripple' | 'scramble' | 'chromatic' | 'relight' | 'burnish' | 'ink'`)
 * AND **full custom GLSL** (`displace` / `shade` / `params` / `depth`).
 */
export function defineHover<P extends FieldEffectParams = FieldEffectParams>(spec: CustomHoverSpec<P>): CustomHover<P> {
  if ('mode' in spec && typeof spec.mode === 'string') {
    return wrapCustom('hover', buildHoverModeSpec(spec)) as unknown as CustomHover<P>;
  }
  return wrapCustom('hover', spec as FieldEffectSpec<P>);
}

/**
 * Defines a reusable custom click / tap response that works identically on `mountGlyphField()`, `background()`,
 * `defineBackground()`, and `<AsciiBackground />` / `<AsciiField />` via `click: myClick` (or `tap: myClick`).
 *
 * Supports:
 * 1. **Zero-GLSL declarative modes** (`mode: 'ring' | 'shockwave' | 'bloom' | 'ink' | 'decode' | 'ripple' | 'flash' | 'vortex' | 'prism'`)
 * 2. **Ergonomic per-click GLSL** (`onClick` / `onDisplace` with `clickPos`, `clickAge`, `clickDist`, `clickDir`, `clickFade`, `clickDepth`)
 * 3. **Full custom GLSL** (`displace` / `shade` / `params` / `depth`)
 */
export function defineClick<P extends FieldEffectParams = FieldEffectParams>(spec: CustomClickSpec<P>): CustomClick<P> {
  if ('mode' in spec && typeof spec.mode === 'string') {
    return wrapCustom('click', buildClickModeSpec(spec)) as unknown as CustomClick<P>;
  }
  if ('onClick' in spec || 'onDisplace' in spec) {
    const cb = spec as CustomClickCallbackSpec<P>;
    const withDepth = !!cb.depth;
    return wrapCustom('click', {
      name: cb.name,
      params: cb.params,
      displace: cb.onDisplace?.trim() ? wrapClickLoop(cb.onDisplace, withDepth) : undefined,
      shade: cb.onClick?.trim() ? wrapClickLoop(cb.onClick, withDepth) : undefined,
      animate: cb.animate,
      depth: withDepth,
    });
  }
  return wrapCustom('click', spec as FieldEffectSpec<P>);
}

/** Alias for `defineClick()` for codebases using the `tap` naming convention. */
export const defineTap = defineClick;
