import { defineFieldEffect, type FieldEffect } from './field-effects';
import { isPremiumClick, isPremiumHover, type PremiumClickName, type PremiumHoverName } from './premium-names';

export { isPremiumClick, isPremiumHover, type PremiumClickName, type PremiumHoverName };

/**
 * Premium pointer and press effects, written on the public `defineFieldEffect` API so every one of them is also a worked
 * example. They read the picture itself (`source`, `sourceBlur`), its relief (the luminance gradient, plus the depth map's
 * normal on photos and video), the pointer's motion (`velocity`) and each press (`tapAt`), so the same preset looks the same
 * over a photo, a video or a generated background. Each call makes an effect of its own with live `params`.
 */

/** Shared GLSL: the surface's relief as a normal, from the picture's luminance and the depth map where there is one. */
const RELIEF = `
      vec2 e = cellUv * 1.25;
      const vec3 Y = vec3(.2126, .7152, .0722);
      float hl = dot(sourceBlur(uv - vec2(e.x, 0.), 1.), Y), hr = dot(sourceBlur(uv + vec2(e.x, 0.), 1.), Y);
      float hu = dot(sourceBlur(uv - vec2(0., e.y), 1.), Y), hd = dot(sourceBlur(uv + vec2(0., e.y), 1.), Y);
      vec3 n = normalize(vec3((hl - hr) * 2.6 * params.relief + normal.x * .9, (hu - hd) * 2.6 * params.relief + normal.y * .9, 1.));`;


type Params = Record<string, number>;

const HOVERS: Record<PremiumHoverName, { label: string; description: string; params: Params; displace?: string; shade: string }> = {
  'liquid-glass': {
    label: 'Liquid glass',
    description: 'A glass lens rides the cursor, stretching with its speed: it magnifies what it covers, splits light at the rim and catches a specular highlight.',
    params: { radius: 0.22, strength: 1.42, dispersion: 0.41, tint: 0.27 },
    displace: `
      vec2 d = (uv - pointer) * vec2(aspect, 1.), v = velocity * vec2(aspect, 1.);
      float sp = length(v);
      vec2 dir = sp > 1e-3 ? v / sp : vec2(1., 0.);
      vec2 q = vec2(dot(d, dir) / (1. + min(sp * .5, .7)), dot(d, vec2(-dir.y, dir.x)));
      float r = length(q) / params.radius, dome = sqrt(max(0., 1. - r * r));
      at -= (uv - pointer) * (1. - smoothstep(.0, 1., r)) * (.3 + .3 * dome) * params.strength * pointerOn;`,
    shade: `
      vec2 d = (uv - pointer) * vec2(aspect, 1.), v = velocity * vec2(aspect, 1.);
      float sp = length(v);
      vec2 dir = sp > 1e-3 ? v / sp : vec2(1., 0.);
      vec2 q = vec2(dot(d, dir) / (1. + min(sp * .5, .7)), dot(d, vec2(-dir.y, dir.x)));
      float r = length(q) / params.radius, dome = sqrt(max(0., 1. - r * r));
      float inside = (1. - smoothstep(.86, 1., r)) * pointerOn, rim = exp(-pow((r - .93) / .085, 2.)) * pointerOn;
      vec3 nrm = normalize(vec3(r > 1e-4 ? q / length(q) * min(r, 1.) : vec2(0.), dome + .05));
      float spec = pow(max(0., dot(nrm, normalize(vec3(-.42, -.58, .7)))), 28.) * inside;
      // The rim splits light: red outside, blue inside, as a lens edge does.
      vec2 radial = uv - pointer;
      float off = params.dispersion * .05;
      vec3 split = vec3(source(uv + radial * off).r, source(uv).g, source(uv - radial * off).b);
      float hue = clamp(r * 1.6 - .9, 0., 1.);
      vec3 fringe = mix(vec3(.25, .55, 1.), vec3(1., .42, .62), hue);
      float shadow = exp(-pow((r - 1.12) / .1, 2.)) * pointerOn;
      tone = clamp(tone * (1. + .3 * inside) * (1. - .45 * shadow * params.strength) + (rim * .75 + spec * 1.5) * params.strength, 0., 1.);
      ink = mix(mix(split * 1.35, fringe, .6), vec3(1.), clamp(spec * 1.5, 0., 1.));
      inkAmount = clamp((rim + spec * 1.2) * params.tint * 1.6, 0., 1.);`,
  },
  'gold-burnish': {
    label: 'Gold burnish',
    description: 'A warm light under the cursor rakes across the picture\'s relief: high points catch a brushed-gold highlight, low points fall into shadow.',
    params: { radius: 0.24, strength: 1, tint: 0.6, relief: 0.73 },
    shade: `${RELIEF}
      vec3 L = normalize(vec3((pointer - uv) * vec2(aspect, 1.), .28));
      float diff = max(0., dot(n, L)), spec = pow(max(0., dot(n, normalize(L + vec3(0., 0., 1.)))), 14.);
      float brush = .72 + .28 * noise(vec2(uv.y * 520., uv.x * 9.));
      float k = exp(-pow(length((uv - pointer) * vec2(aspect, 1.)) / params.radius, 2.)) * pointerOn * params.strength;
      tone = clamp(tone * (1. + .35 * k) + k * (spec * 1.3 * brush + (diff - .5) * .45), 0., 1.);
      ink = mix(vec3(.8, .55, .17), vec3(1., .93, .7), clamp(spec * 1.4, 0., 1.));
      inkAmount = clamp(k * params.tint * (.75 + .5 * spec) * 1.3, 0., 1.);`,
  },
  'studio-light': {
    label: 'Studio light',
    description: 'The cursor is a softbox over the surface: forms turn toward it and fall away into shadow, with a clean highlight on the near edges.',
    params: { radius: 0.42, strength: 0.62, relief: 0.75, height: 0.57 },
    shade: `${RELIEF}
      vec3 L = normalize(vec3((pointer - uv) * vec2(aspect, 1.), params.height));
      float diff = dot(n, L), spec = pow(max(0., dot(n, normalize(L + vec3(0., 0., 1.)))), 48.);
      float k = smoothstep(params.radius * 1.6, 0., length((uv - pointer) * vec2(aspect, 1.))) * pointerOn * params.strength;
      tone = clamp(mix(tone, tone * (.3 + 1.25 * max(0., diff)) + spec * .9, k), 0., 1.);`,
  },
  'silk-fold': {
    label: 'Silk fold',
    description: 'The picture folds like silk along the cursor\'s path, its creases catching a pearl sheen, and smooths out when the hand stops.',
    params: { radius: 0.27, strength: 0.89, folds: 0.58, tint: 0.29 },
    displace: `
      vec2 d = (uv - pointer) * vec2(aspect, 1.);
      float k = exp(-dot(d, d) / (params.radius * params.radius)) * pointerOn;
      float sp = min(length(velocity), 3.);
      vec2 dir = sp > 1e-3 ? velocity / length(velocity) : vec2(0.), perp = vec2(-dir.y, dir.x);
      float fold = sin(dot(d, perp) * 42. * params.folds + time * 1.6 * motion);
      at -= (dir * min(sp, 1.5) * .012 + perp * fold * .005 * min(1., sp + .2)) * k * params.strength;`,
    shade: `
      vec2 d = (uv - pointer) * vec2(aspect, 1.);
      float k = exp(-dot(d, d) / (params.radius * params.radius)) * pointerOn;
      float sp = min(length(velocity), 3.);
      vec2 dir = sp > 1e-3 ? velocity / length(velocity) : vec2(0.), perp = vec2(-dir.y, dir.x);
      float fold = sin(dot(d, perp) * 42. * params.folds + time * 1.6 * motion);
      float sheen = pow(fold * .5 + .5, 3.) * k * min(1., sp * .8 + .15) * params.strength;
      tone = clamp(tone + sheen * .9 - (1. - fold) * .06 * k, 0., 1.);
      ink = mix(vec3(.78, .74, .92), vec3(1., .97, .93), fold * .5 + .5);
      inkAmount = clamp(sheen * params.tint * 2.4, 0., 1.);`,
  },
};

/** Loops over the presses an effect can see, with the press's position in aspect space and its geodesic distance over the surface. */
const EACH_TAP = (body: string) => `
      for (int i = 0; i < 4; i++) {
        vec4 t = tapAt(i);
        if (t.w <= 0.) continue;
        vec2 d = (uv - t.xy) * vec2(aspect, 1.);
        float r = length(d) + 1e-4;
        ${body}
      }`;

const CLICKS: Record<PremiumClickName, { label: string; description: string; params: Params; displace?: string; shade: string }> = {
  'liquid-glass': {
    label: 'Liquid glass',
    description: 'A press drops a glass ripple: one refracting front that bends the picture, splits light along its crest and glints where it faces the light.',
    params: { speed: 1.16, width: 0.04, strength: 1.16, tint: 0.64 },
    displace: EACH_TAP(`
        float x = (r - t.z * params.speed) / params.width;
        float w = -x * exp(-x * x) * t.w * exp(-t.z * 1.4);
        at += (d / r) / vec2(aspect, 1.) * w * params.width * .7 * params.strength * motion;`),
    shade: `
      float crestAll = 0., glint = 0., hueAll = 0.;${EACH_TAP(`
        float x = (r - t.z * params.speed) / params.width;
        float fade = t.w * exp(-t.z * 1.4);
        float crest = exp(-x * x) * fade;
        crestAll += crest; hueAll += x * crest;
        glint += pow(max(0., dot(d / r, normalize(vec2(-.6, -.8)))), 3.) * crest * smoothstep(.4, 0., abs(x + .35));`)}
      float h = clamp(hueAll / max(crestAll, 1e-3) * .5 + .5, 0., 1.);
      tone = clamp(tone + (crestAll * .8 + glint * 1.4) * params.strength, 0., 1.);
      ink = mix(mix(vec3(1., .45, .6), vec3(.3, .6, 1.), h), vec3(1.), clamp(glint, 0., 1.));
      inkAmount = clamp(crestAll * params.tint * 1.5 + glint * .6, 0., 1.);`,
  },
  'gold-bloom': {
    label: 'Gold bloom',
    description: 'A warm bloom of gold light opens from the press and flows over the surface: across the subject first, then down its depth into the ground.',
    params: { speed: 0.46, width: 0.04, strength: 0.84, tint: 1.06, depthBend: 1.78 },
    shade: `
      float bloom = 0., crestAll = 0.;${EACH_TAP(`
        vec4 td = depthAt(t.xy);
        float geo = r + abs(depth - td.r) * params.depthBend * .35 + abs(subject - td.a) * .12;
        float front = t.z * params.speed, fade = t.w * exp(-t.z * 1.25);
        float crest = exp(-pow((geo - front) / params.width, 2.)) * fade;
        crestAll += crest;
        bloom += crest + smoothstep(front, front - params.width * 4., geo) * exp(-t.z * 2.2) * t.w * .35;`)}
      float spark = step(.86, hash(cell + floor(time * 18.))) * crestAll;
      tone = clamp(tone * (1. + bloom * .6) + (bloom * .85 + spark * .7) * params.strength, 0., 1.);
      glyph += floor(crestAll * 2. + .5);
      ink = mix(vec3(.74, .5, .16), vec3(1., .9, .6), clamp(crestAll + spark, 0., 1.));
      inkAmount = clamp(bloom * params.tint * 1.5, 0., 1.);`,
  },
  'ink-drop': {
    label: 'Ink drop',
    description: 'A drop of ultramarine ink lands where you press, feathers out along the grain of the paper and slowly lifts away.',
    params: { size: 0.37, life: 3.03, strength: 0.71, tint: 0.43 },
    shade: `
      float blot = 0., edge = 0.;${EACH_TAP(`
        float grow = params.size * (1. - exp(-t.z * 2.6));
        float ragged = grow * (1. + (fbm(uv * 11. + t.xy * 17.) - .5) * .55);
        float fade = t.w * exp(-pow(t.z / params.life, 2.));
        float b = smoothstep(ragged, ragged - .025, r) * fade;
        blot = max(blot, b);
        edge = max(edge, exp(-pow((r - ragged) / .012, 2.)) * fade);`)}
      tone = clamp(mix(tone, max(tone, .9), blot * params.strength) + edge * .25, 0., 1.);
      glyph += floor(blot * 2. + .5);
      ink = mix(vec3(.1, .2, .78), vec3(.04, .08, .4), edge);
      inkAmount = clamp(max(blot, edge) * params.tint, 0., 1.);`,
  },
  'silk-sweep': {
    label: 'Silk sweep',
    description: 'A band of pearl light sweeps out from the press over the surface\'s depth, combed into fine silk threads, and fades as it passes.',
    params: { speed: 0.37, width: 0.18, strength: 0.63, tint: 0.45, depthBend: 1.07 },
    shade: `
      float band = 0.;${EACH_TAP(`
        vec4 td = depthAt(t.xy);
        float geo = r + abs(depth - td.r) * params.depthBend * .3;
        float x = (geo - t.z * params.speed) / params.width;
        band += exp(-x * x) * t.w * exp(-t.z * 1.1) * (x < 0. ? 1. : .6);`)}
      float threads = .65 + .35 * sin((uv.x * aspect + uv.y) * 260. + noise(uv * 40.) * 6.);
      tone = clamp(tone * (1. + band * .5) + band * threads * 1. * params.strength, 0., 1.);
      ink = mix(vec3(.82, .8, .96), vec3(1., .98, .95), threads);
      inkAmount = clamp(band * params.tint * 1.8, 0., 1.);`,
  },
  'glyph-decode': {
    label: 'Glyph decode',
    description: 'A ring of characters scrambles outward from the press, decoding back into the picture behind its front like type settling into place.',
    params: { speed: 0.38, width: 0.05, strength: 0.6, steps: 9 },
    shade: `
      float ringAll = 0.;${EACH_TAP(`
        float x = (r - t.z * params.speed) / params.width;
        ringAll += exp(-x * x * (x > 0. ? 3. : .6)) * t.w * exp(-t.z * 1.2);`)}
      float roll = hash(cell + floor(time * 22.) * motion);
      glyph += floor((roll - .5) * 2. * params.steps * clamp(ringAll, 0., 1.) * params.strength + .5);
      tone = clamp(tone + ringAll * (.25 + .55 * roll) * params.strength, 0., 1.);`,
  },
};

const DEPTH_HOVERS = new Set<PremiumHoverName>(['gold-burnish', 'studio-light']);
const DEPTH_CLICKS = new Set<PremiumClickName>(['gold-bloom', 'silk-sweep']);

/** The premium hovers, for pickers and docs. */
export const PREMIUM_HOVERS = (Object.keys(HOVERS) as PremiumHoverName[]).map(value => ({ value, label: HOVERS[value].label, description: HOVERS[value].description, params: { ...HOVERS[value].params } }));
/** The premium clicks, for pickers and docs. */
export const PREMIUM_CLICKS = (Object.keys(CLICKS) as PremiumClickName[]).map(value => ({ value, label: CLICKS[value].label, description: CLICKS[value].description, params: { ...CLICKS[value].params } }));


/**
 * A premium hover as a field effect: pass it to `effects` on a glyph field, or as `cursor` on a background.
 * `params` overrides the preset's tuned values; every param stays live on `effect.params`.
 */
export function premiumHover(name: PremiumHoverName, params: Params = {}): FieldEffect {
  const spec = HOVERS[name];
  if (!spec) throw new Error(`Unknown premium hover "${name}". Use one of: ${Object.keys(HOVERS).join(', ')}.`);
  return defineFieldEffect({
    name: `hover-${name}`, params: { ...spec.params, ...params },
    displace: spec.displace, shade: spec.shade, depth: DEPTH_HOVERS.has(name),
  });
}

/**
 * A premium click as a field effect: pass it as `tap` on a background, or in `effects` (with `tap: 'none'`) on a glyph field
 * over a photo or video. It reads each press itself, from the pointer and from `field.pulse()`.
 */
export function clickEffect(name: PremiumClickName, params: Params = {}): FieldEffect {
  const spec = CLICKS[name];
  if (!spec) throw new Error(`Unknown premium click "${name}". Use one of: ${Object.keys(CLICKS).join(', ')}.`);
  return defineFieldEffect({
    name: `click-${name}`, params: { ...spec.params, ...params },
    displace: spec.displace, shade: spec.shade, depth: DEPTH_CLICKS.has(name),
  });
}
