# Effect recipes

One worked `defineFieldEffect` / `defineHover` / `defineClick` per common ask, each checked to compile in WebGL2. Every one runs on a photo, a video, or any of the 25 curated backgrounds: pass it in `effects` on `mountGlyphField()`, or as canonical `hover` (hovers) or `click` (clicks) on `background()` or `mountGlyphField()` (`cursor` and `tap` remain backward-compatible aliases; `defineHover` and `defineClick` from `asciify-engine/backgrounds` or `asciify-engine/field` also support 11 hover and 9 click zero-GLSL declarative modes plus ergonomic per-click `onClick` / `onDisplace`). Inputs and outputs: [glyph-field.md](glyph-field.md#custom-effects-433-experimental) and [make-your-own.md](make-your-own.md).

To build a new one, start from the nearest recipe and change one thing at a time. Keep distances round with `(uv - p) * vec2(aspect, 1.)`, multiply pointer effects by `pointerOn`, and for custom click shaders either use `defineClick({ onClick, onDisplace })` (which provides `clickPos`, `clickAge`, `clickDist`, `clickDir`, `clickFade`, `clickDepth` automatically) or loop presses with `for (int i = 0; i < 4; i++)` over `tapAt(i)` (skip slots whose `w` is 0).

## Comet trail: a glowing tail streams behind the cursor, longer the faster it moves

```ts
defineFieldEffect({
  name: 'comet',
  params: { length: 0.25, width: 0.04 },
  shade: `
    vec2 d = (uv - pointer) * vec2(aspect, 1.);
    vec2 back = -normalize(velocity * vec2(aspect, 1.) + 1e-5);
    float along = dot(d, back), across = dot(d, vec2(-back.y, back.x));
    float len = params.length * min(1., pointerSpeed * .6);
    float tail = step(0., along) * smoothstep(len, 0., along) * exp(-pow(across / (params.width * (1. - along / max(len, 1e-3) * .7)), 2.));
    tone = clamp(tone + tail * pointerOn, 0., 1.);
  `,
});
```

## Chromatic aberration lens: RGB channels split around the cursor

```ts
defineFieldEffect({
  name: 'chroma',
  params: { radius: 0.2, split: 0.02 },
  shade: `
    vec2 d = uv - pointer; float k = smoothstep(params.radius, 0., length(d * vec2(aspect, 1.))) * pointerOn;
    vec3 c = vec3(source(uv + d * params.split * 8. * k).r, source(uv).g, source(uv - d * params.split * 8. * k).b);
    ink = c; inkAmount = k; tone = clamp(tone + k * .15, 0., 1.);
  `,
});
```

## Depth of field: sharp under the cursor, everything else softly out of focus

```ts
defineFieldEffect({
  name: 'focus',
  params: { radius: 0.18, blur: 3 },
  shade: `
    float k = smoothstep(0., params.radius * 2., length((uv - pointer) * vec2(aspect, 1.)));
    vec3 soft = sourceBlur(uv, params.blur * k * pointerOn);
    tone = mix(tone, dot(soft, vec3(.2126, .7152, .0722)), k * pointerOn);
  `,
});
```

## Press and hold to charge energy, release to burst

```ts
defineFieldEffect({
  name: 'charge',
  params: { radius: 0.12 },
  shade: `
    float r = length((uv - pointer) * vec2(aspect, 1.));
    float charge = exp(-pow(r / (params.radius * (.4 + pressed)), 2.)) * pressed * (.6 + .4 * sin(time * 30.));
    float burst = 0.;
    for (int i = 0; i < 4; i++) burst += tapWave(i, uv, .9, .03);
    tone = clamp(tone + charge * .8 + burst * .7, 0., 1.);
  `,
});
```

## Click lights up only the subject of the photo, not the background

```ts
defineFieldEffect({
  name: 'subject-flash',
  params: { strength: 1 },
  depth: true,
  shade: `
    float f = 0.;
    for (int i = 0; i < 4; i++) { vec4 t = tapAt(i); if (t.w > 0.) f = max(f, exp(-t.z * 2.) * t.w); }
    tone = clamp(tone + f * smoothstep(.4, .7, subject) * .6 * params.strength, 0., 1.);
  `,
});
```

## 3D parallax: near parts of the photo move more than far ones when the cursor moves

```ts
defineFieldEffect({
  name: 'parallax',
  params: { amount: 0.03 },
  depth: true,
  displace: `
    at += (pointer - .5) * (1. - depth) * params.amount * pointerOn;
  `,
});
```

## Glyph confetti: a click scatters random characters outward

```ts
defineFieldEffect({
  name: 'confetti',
  params: { speed: 0.7, steps: 8 },
  shade: `
    float ring = 0.;
    for (int i = 0; i < 4; i++) ring += tapWave(i, uv, params.speed, .06);
    float roll = hash(cell + floor(time * 20.));
    glyph += floor((roll - .5) * 2. * params.steps * min(1., ring) + .5);
    tone = clamp(tone + ring * step(.7, roll), 0., 1.);
    ink = vec3(roll, hash(cell + 3.), 1. - roll); inkAmount = min(1., ring) * step(.7, roll);
  `,
});
```

## Magnetic swirl: the picture twists around the cursor with speed

```ts
defineFieldEffect({
  name: 'swirl',
  params: { radius: 0.2, twist: 2 },
  displace: `
    vec2 d = (uv - pointer) * vec2(aspect, 1.); float r = length(d);
    float a = params.twist * smoothstep(params.radius, 0., r) * pointerOn * (.3 + min(1., pointerSpeed));
    d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
    at = pointer + d / vec2(aspect, 1.);
  `,
});
```

## Neon outline: edges of the image glow in cyan near the cursor

```ts
defineFieldEffect({
  name: 'neon-edges',
  params: { radius: 0.25 },
  shade: `
    vec2 e = cellUv; float gx = dot(source(uv + vec2(e.x, 0.)) - source(uv - vec2(e.x, 0.)), vec3(.33));
    float gy = dot(source(uv + vec2(0., e.y)) - source(uv - vec2(0., e.y)), vec3(.33));
    float edge = smoothstep(.05, .25, length(vec2(gx, gy)));
    float k = smoothstep(params.radius, 0., length((uv - pointer) * vec2(aspect, 1.))) * pointerOn * edge;
    tone = clamp(tone + k, 0., 1.); ink = vec3(.2, 1., .95); inkAmount = k;
  `,
});
```

## Rain ripples: every click leaves several concentric rings like rain on a pond

```ts
defineFieldEffect({
  name: 'pond',
  params: { speed: 0.4 },
  displace: `
    for (int i = 0; i < 4; i++) { vec4 t = tapAt(i); if (t.w <= 0.) continue;
      vec2 d = (uv - t.xy) * vec2(aspect, 1.); float r = length(d) + 1e-4;
      at += d / r / vec2(aspect, 1.) * sin(r * 90. - t.z * 18.) * exp(-r * 6.) * exp(-t.z * 1.5) * .006 * t.w; }
  `,
  shade: `
    float w = 0.; for (int i = 0; i < 4; i++) { vec4 t = tapAt(i); if (t.w <= 0.) continue;
      float r = length((uv - t.xy) * vec2(aspect, 1.)); w += max(0., sin(r * 90. - t.z * 18.)) * exp(-r * 6.) * exp(-t.z * 1.5) * t.w; }
    tone = clamp(tone + w * .5, 0., 1.);
  `,
});
```

## Velocity smear: the image smears in the direction of fast cursor motion

```ts
defineFieldEffect({
  name: 'smear',
  params: { radius: 0.2 },
  displace: `
    float k = smoothstep(params.radius, 0., length((uv - pointer) * vec2(aspect, 1.))) * pointerOn;
    at -= velocity * .04 * k;
  `,
});
```

## Spotlight: darken everything except a soft circle around the cursor

```ts
defineFieldEffect({
  name: 'spot',
  params: { radius: 0.22 },
  shade: `
    float k = smoothstep(params.radius, params.radius * .4, length((uv - pointer) * vec2(aspect, 1.)));
    tone *= mix(1., .15 + .85 * k, pointerOn);
  `,
});
```
