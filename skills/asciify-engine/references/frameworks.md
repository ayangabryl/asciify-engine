# Framework Adapters & Web Components (React, Vue, Svelte, Angular, Astro, Solid & Elements)

`asciify-engine` v5.7.0 ships **26** tree-shaken entry points including six dedicated, SSR-safe framework adapters — **`asciify-engine/react`**, **`asciify-engine/vue`**, **`asciify-engine/svelte`**, **`asciify-engine/angular`**, **`asciify-engine/astro`**, and **`asciify-engine/solid`** — plus standalone **Web Components** in **`asciify-engine/elements`** (and zero-JS CDN auto-define **`asciify-engine/elements/auto`**) for Angular `CUSTOM_ELEMENTS_SCHEMA`, Astro, Lit, HTMX, Rails, Laravel, and plain HTML.

Every adapter shares the exact same unified v5.7.0 engine options across all **25 curated backgrounds** (or custom `defineBackground()`), **11 optical finishes** (`plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, `silk`), **23 GPU marks** (including true 2×4 Retina GPU `braille` & `octant`), **12 built-in hovers** (`defineHover()`), **8 built-in clicks** (`defineClick()`), **21 unified `PALETTES`** / **21 `SHADER_PALETTES`** (incl. 4 WCAG AAA), **31 `CHARACTER_SETS`**, `post`, 3D `depth`, `audio`, `clear`, and deterministic `frame`/`fps`/`time`/`seed` video clocks.

> **Canonical conventions across every framework:**
> - Always use canonical `hover:` and `click:` (never legacy `cursor:` or `tap:`).
> - Always pass hex colours via `color:` and numeric strength via `tint:` (never pass a hex string to `tint`).
> - Never hand-roll raw `<canvas>` ASCII, dither, or shader loops — use presets or programmable `defineBackground`, `defineHover`, `defineClick`, `mountCellProgram`, and `createAsciiCanvas`.
> - All imports are `sideEffects: false` and touch zero DOM/WebGL/timers at module load, so top-level imports are safe in Next.js, Nuxt, SvelteKit, Angular SSR, Remix, and Astro.

## Framework Matrix

| Framework | Entry Point | Primitives | Runtime / Peer Deps |
| --- | --- | --- | --- |
| **React 17–19 & Next.js** | `asciify-engine/react` | `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `createAsciifyComponent`, `preloadBackground` + **27 shadcn CLI items** | Optional `react >= 17` peer dep (~2.0 KB gz) |
| **Vue 3.3+ & Nuxt 3** | `asciify-engine/vue` | `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `useAsciiBackground`, `useAsciiField`, `useAsciify`, `createAsciifyComponent`, `vAsciiBackground`, `vAsciify`, `vAsciiField`, `preloadBackground` | Optional `vue >= 3.3` peer dep |
| **Svelte 3/4/5 & SvelteKit** | `asciify-engine/svelte` | `use:asciiBackground`, `use:asciiHero`, `use:asciiField`, `use:asciify`, `createAsciifyAction` | **Zero** runtime dependencies (native Svelte 5 runes ready) |
| **Angular 16–20 (Standalone, Signals, Zoneless, SSR)** | `asciify-engine/angular` | `createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, `createAsciifyController` (`NgZone` + `DestroyRef`) | **Zero** `@angular/core` runtime coupling |
| **Astro (`.astro` Zero-JS & View Transitions `<ClientRouter />`)** | `asciify-engine/astro` | `astroHeroAttrs`, `astroBackgroundAttrs`, `astroFieldAttrs`, `initAsciifyAstro`, `hydrateAsciifyAstro`, `onAstroPageLoad`, `mountAstroHero`, `mountAstroBackground`, `mountAstroField`, `mountAsciifyAstro`, `registerAsciifyElements`, `preloadBackground` | **Zero** runtime dependencies (zero Astro package imports, 100% SSR safe) |
| **SolidJS & SolidStart** | `asciify-engine/solid` | `<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciiBackground`, `createAsciiField`, `createAsciify`, `createAsciifyComponent`, directives `asciiHero`/`asciiBackground`/`asciiField`/`asciify`, `preloadBackground` | Fine-grained signals, SSR safe |
| **Standalone Web Components & Zero-JS CDN (HTMX, Rails, Laravel, Lit, HTML)** | `asciify-engine/elements` & `asciify-engine/elements/auto` | `registerAsciifyElements()`, `AsciiHeroElement`, `AsciiBackgroundElement`, `AsciiFieldElement`, `preloadBackground` → `<ascii-background>`, `<ascii-hero>`, `<ascii-field>` (auto-defined via CDN `https://esm.sh/asciify-engine/elements/auto`) | **Zero** runtime dependencies |
| **Remotion, Hyperframes, Motion Canvas & FFmpeg** | `asciify-engine/video` + `/react` | `enableVideoRenderMode()`, `preloadBackground()`, `createVideoBackground()`, `createVideoField()`, `renderVideoFrameSequence()` | **Zero** React deps on `/video`; see [video-frameworks.md](video-frameworks.md) |

---

## 1. React & Next.js (`asciify-engine/react`)

`asciify-engine/react` is SSR-safe, React StrictMode double-mount safe, and keeps callbacks stable across re-renders so inline handlers never remount the GPU field. In **Next.js App Router**, add `'use client';` at the top of any component file that renders Asciify hooks or interactive components.

### Drop-in `<AsciiHero>`, `<AsciiBackground>`, and `<AsciiField>`

```tsx
'use client';

import { AsciiHero, AsciiBackground, AsciiField } from 'asciify-engine/react';

export function LandingHero() {
  return (
    <AsciiHero
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      hover="liquid-glass"
      click="gold-bloom"
      autoClear
      style={{ minHeight: '80vh', display: 'grid', placeItems: 'center' }}
    >
      <h1>Living type behind every pixel.</h1>
    </AsciiHero>
  );
}

export function CardBackdrop() {
  return (
    <AsciiBackground
      preset="topographic"
      finish="ascii"
      palette="obsidian"
      hover="lantern"
      click="ring"
      cellSize={10}
      style={{ position: 'relative', minHeight: 320 }}
    />
  );
}

export function OctantPhotoField() {
  return (
    <AsciiField
      source="/portrait.jpg"
      mark="octant"
      cellSize={8}
      hover="liquid-glass"
      click="ink-drop"
      style={{ width: '100%', height: 480 }}
    />
  );
}
```

### Hooks (`useAsciiBackground`, `useAsciiField`, `useAsciify`) & Preloading

All three hooks return a `[ref, handle]` tuple (`handle` is `null` during SSR and until mount), diff changed options through `.update()`, seek deterministic `frame`/`fps`/`time` synchronously via `useLayoutEffect`, and call `.destroy()` on unmount.

```tsx
'use client';

import { useEffect } from 'react';
import {
  useAsciiBackground,
  useAsciiField,
  useAsciify,
  preloadBackground,
} from 'asciify-engine/react';
import { odometer } from 'asciify-engine/components';

export function MetricsBanner({ revenue }: { revenue: number }) {
  // Warm dynamic string preset ahead of mount (eliminates Frame-0 blank flash)
  useEffect(() => {
    void preloadBackground('shaderPrism');
  }, []);

  const [bgRef] = useAsciiBackground({
    preset: 'shaderPrism',
    finish: 'grain',
    palette: 'thermal-prism',
    hover: 'ripple',
    click: 'gold-bloom',
  });

  const [odometerRef] = useAsciify(odometer, {
    value: revenue,
    format: (n: number) => `$${n.toLocaleString('en-US')}`,
  });

  const [canvasRef] = useAsciiField({
    scene: 'caustics',
    mark: 'braille',
    cellSize: 10,
    hover: 'fluid',
    click: 'ring',
  });

  return (
    <section ref={bgRef} style={{ position: 'relative', padding: '4rem' }}>
      <span ref={odometerRef} />
      <canvas ref={canvasRef} style={{ width: 240, height: 120 }} />
    </section>
  );
}
```

### Custom Effects & Design-System Wrappers (`createAsciifyComponent`)

Pass any custom `defineBackground()`, `defineHover()`, or `defineClick()` directly to `<AsciiHero>` or `useAsciiBackground`, or wrap any kit function into a typed component with `createAsciifyComponent(odometer, 'span')`:

```tsx
'use client';

import { AsciiHero, createAsciifyComponent } from 'asciify-engine/react';
import { defineHover, defineClick } from 'asciify-engine/backgrounds';
import { decode } from 'asciify-engine/components';

const brandHover = defineHover({ name: 'brand-vortex', mode: 'vortex', radius: 0.25, color: '#38bdf8' });
const brandClick = defineClick({ name: 'brand-prism', mode: 'prism', speed: 1.2, color: '#f472b6' });

export const AsciiHeadline = createAsciifyComponent(decode, 'h1');

export function CustomHero() {
  return (
    <AsciiHero preset="shaderRibbon" finish="hybrid" hover={brandHover} click={brandClick} autoClear>
      <AsciiHeadline options={{ scramble: true, settle: 'text' }}>
        Built for speed
      </AsciiHeadline>
    </AsciiHero>
  );
}
```

### 27 shadcn CLI Registry Items (React + Tailwind — 100% Coverage)

Copy any of the **27** production-tested React + Tailwind components (all **25** flagship catalog components + **2** dither utilities) directly into `components/asciify/<slug>.tsx` via the shadcn CLI (`https://asciify.org/r/registry.json`, namespace `@asciify`):

```sh
npx shadcn@latest add https://asciify.org/r/ascii-hero.json
npx shadcn@latest add https://asciify.org/r/silk-veil.json
# Or with "@asciify": "https://asciify.org/r/{name}.json" in components.json:
npx shadcn@latest add @asciify/dual-reality
```

All **27** published slugs (`https://asciify.org/r/<name>.json`): `ascii-hero`, `asciify-background`, `asciify-globe`, `dither-gradient`, `dither-image`, `dither-pattern`, `dither-studio`, `wave-transition`, `wrapped-field`, `silk-veil`, `voice-orb`, `text-decode`, `ascii-wordmark`, `ascii-compare`, `spatial-relight`, `luxury-field`, `glyph-odometer`, `stream-text`, `dual-reality`, `variable-copy`, `morph-hero`, `image-accordion`, `ascii-video`, `ascii-dropzone`, `ascii-disintegrate`, `ascii-chart`, and `ai-thinking`. See [components.md](components.md) and [agents-mcp.md](agents-mcp.md).

---

## 2. Vue 3 & Nuxt 3 (`asciify-engine/vue`)

`asciify-engine/vue` ships idiomatic Vue 3.3+ components (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciifyComponent`), Composition API composables (`useAsciiBackground`, `useAsciiField`, `useAsciify`), custom directives (`vAsciiBackground`, `vAsciify`, `vAsciiField`), and `preloadBackground` (`vue >= 3.3` is an optional peer dependency of this entry only). Top-level imports perform zero DOM work and mount only inside client lifecycle hooks, so **Nuxt 3 SSR works directly** (`<ClientOnly>` is optional — use it only if you prefer not to SSR-render the inner slot markup).

### Components: `<AsciiHero>`, `<AsciiBackground>`, and `<AsciiField>`

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { AsciiHero, AsciiBackground, AsciiField } from 'asciify-engine/vue';

const finish = ref<'hybrid' | 'mercury' | 'grain'>('hybrid');
</script>

<template>
  <AsciiHero
    preset="shaderArcs"
    :finish="finish"
    palette="thermal-violet"
    hover="liquid-glass"
    click="gold-bloom"
    :auto-clear="true"
    style="min-height: 80vh; display: grid; place-items: center"
  >
    <h1>Living type behind every pixel.</h1>
  </AsciiHero>

  <AsciiBackground
    preset="contour"
    finish="ascii"
    palette="obsidian"
    hover="lantern"
    click="ring"
    style="min-height: 280px"
  />

  <AsciiField
    source="/portrait.jpg"
    mark="octant"
    :cell-size="8"
    hover="liquid-glass"
    click="ink-drop"
    style="width: 100%; height: 420px"
  />
</template>
```

### Composables: `useAsciiBackground`, `useAsciiField`, and `useAsciify`

Each composable accepts a plain object, `Ref`, `ComputedRef`, `reactive`, or getter `() => options` (via Vue's `toValue()`), returns `{ target, handle }` (plus `seek(seconds)` and `renderFrame(seconds?)` on `useAsciiBackground` / `useAsciiField`), diffs changed options through `.update()`, and destroys automatically on `onBeforeUnmount` (or `onScopeDispose`).

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { useAsciiBackground, useAsciiField, useAsciify } from 'asciify-engine/vue';
import { odometer } from 'asciify-engine/components';

const count = ref(48290);

const { target: heroEl, handle: bgHandle, seek } = useAsciiBackground(() => ({
  preset: 'shaderThermal' as const,
  finish: 'hybrid' as const,
  palette: 'thermal-lime',
  hover: 'liquid-glass' as const,
  click: 'gold-bloom' as const,
}));

const { target: metricEl } = useAsciify(odometer, () => ({ value: count.value }));

const { target: canvasEl } = useAsciiField({
  scene: 'halo',
  mark: 'braille',
  cellSize: 10,
  hover: 'fluid',
  click: 'ring',
});
</script>

<template>
  <section ref="heroEl" style="position: relative; min-height: 60vh">
    <span ref="metricEl" />
    <canvas ref="canvasEl" style="width: 240px; height: 120px" />
  </section>
</template>
```

### Directives: `vAsciiBackground`, `vAsciify` & `vAsciiField`

Register locally in `<script setup>` (Vue automatically binds `vAsciiBackground` to `v-ascii-background`, `vAsciify` to `v-asciify`, and `vAsciiField` to `v-ascii-field`) or globally via `app.directive(...)`:

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { vAsciiBackground, vAsciify } from 'asciify-engine/vue';
import { decode } from 'asciify-engine/components';

const speed = ref(0.9);
</script>

<template>
  <section
    v-ascii-background="{
      preset: 'shaderRibbon',
      finish: 'hybrid',
      palette: 'wrapped-acid',
      hover: 'fluid',
      click: 'gold-bloom',
      speed,
    }"
    style="min-height: 70vh; position: relative"
  >
    <h1 v-asciify="{ mount: decode, options: { scramble: true, settle: 'text' } }">
      Zero-boilerplate Vue directives
    </h1>
  </section>
</template>
```

### Nuxt 3 SSR Usage

Because `asciify-engine/vue` does no work at import time, you can import components, composables, and directives directly in Nuxt 3 pages and layouts without `process.client` import guards:

```vue
<!-- pages/index.vue (Nuxt 3 — SSR-safe; <ClientOnly> is optional) -->
<script setup lang="ts">
import { AsciiHero } from 'asciify-engine/vue';
</script>

<template>
  <AsciiHero
    preset="shaderArcs"
    finish="hybrid"
    palette="thermal-violet"
    hover="liquid-glass"
    click="gold-bloom"
    :auto-clear="true"
    style="min-height: 85vh"
  >
    <h1>Rendered cleanly in Nuxt 3.</h1>
  </AsciiHero>
</template>
```

---

## 3. Svelte 3/4/5 & SvelteKit (`asciify-engine/svelte`)

`asciify-engine/svelte` has **zero runtime dependencies** — it implements Svelte's native Action contract (`(node, params) => { update(next), destroy() }`), making it 100% compatible with **Svelte 3**, **Svelte 4**, **Svelte 5 runes (`$state`, `$derived`)**, and **SvelteKit SSR** (Svelte only invokes `use:` actions in the browser on mount, so SSR outputs clean semantic HTML with zero hydration mismatches).

### Svelte 5 Runes Example (`use:asciiHero`, `use:asciiBackground`, `use:asciiField`, `use:asciify`)

```svelte
<script lang="ts">
  import {
    asciiHero,
    asciiBackground,
    asciiField,
    asciify,
    createAsciifyAction,
  } from 'asciify-engine/svelte';
  import { odometer, decode } from 'asciify-engine/components';

  let finish = $state<'hybrid' | 'grain' | 'mercury'>('hybrid');
  let revenue = $state(48290);

  // Reusable typed Svelte action for any kit component
  const asciiOdometer = createAsciifyAction(odometer);
</script>

<section
  use:asciiHero={{
    preset: 'shaderArcs',
    finish,
    palette: 'thermal-violet',
    hover: 'liquid-glass',
    click: 'gold-bloom',
    autoClear: true,
  }}
  style="min-height: 80vh; display: grid; place-items: center; position: relative;"
>
  <h1 use:asciify={{ mount: decode, options: { scramble: true, settle: 'text' } }}>
    Svelte 5 Runes + WebGL2 ASCII
  </h1>
  <p>Revenue: <span use:asciiOdometer={{ value: revenue }} /></p>
</section>

<div
  use:asciiBackground={{
    preset: 'topographic',
    finish: 'ascii',
    palette: 'obsidian',
    hover: 'lantern',
    click: 'ring',
  }}
  style="min-height: 300px; position: relative;"
/>

<canvas
  use:asciiField={{
    source: '/portrait.jpg',
    mark: 'octant',
    cellSize: 8,
    hover: 'liquid-glass',
    click: 'ink-drop',
  }}
  style="width: 100%; height: 420px;"
/>
```

### SvelteKit SSR Notes

- No `onMount` dynamic `import()` wrapper is required: `asciify-engine/svelte` is `sideEffects: false` and never touches `window` or `document` during SSR.
- Reactive prop changes flow straight into the action's `update(next)` method (calling `.update()` on the mounted GPU handle without remounting or losing WebGL state), and route navigation calls `destroy()` automatically.
- Works identically with custom `defineBackground()`, `defineHover()`, and `defineClick()` from `asciify-engine/backgrounds`.

---

## 4. Angular 16–20 & Web Components (`asciify-engine/angular`)

`asciify-engine/angular` serves two workflows with **zero `@angular/core` runtime coupling**:

1. **Angular 16–20 Controllers** (`createAsciiBackgroundController`, `createAsciiHeroController`, `createAsciiFieldController`, `createAsciifyController`) — designed for **Standalone Components**, **Signals (`signal`, `viewChild`, `effect`)**, **Zone.js (`NgZone.runOutsideAngular`)**, **Zoneless Angular**, and **Angular SSR**.
2. **Standard Web Components** (`registerAsciifyElements()`) — registers `<ascii-background>`, `<ascii-hero>`, and `<ascii-field>` Custom Elements for Angular `CUSTOM_ELEMENTS_SCHEMA`, Astro, Lit, HTMX, Rails, Laravel, and plain HTML.

### Angular 17–20 Standalone + Signals + `NgZone` + `DestroyRef`

Each controller factory accepts a DOM element or Angular `ElementRef` directly (`createAsciiHeroController(target, options, bindOpts)`, `createAsciiBackgroundController(target, options, bindOpts)`, `createAsciiFieldController(target, options, bindOpts)`, `createAsciifyController(mountFn, target, options, bindOpts)`) and returns `{ handle, update(next), seek(seconds), renderFrame(seconds?), destroy() }`.

Passing `ngZone` (`inject(NgZone)`) runs WebGL2 mounting, pointer listeners, and animation frames via `ngZone.runOutsideAngular(...)` so 60–120 fps rendering triggers zero change detection ticks. Passing `destroyRef` (`inject(DestroyRef)`) automatically registers `destroyRef.onDestroy(() => ctrl.destroy())`. In **zoneless** Angular apps, simply omit `ngZone`.

```ts
import {
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  PLATFORM_ID,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  createAsciiHeroController,
  createAsciiFieldController,
  createAsciifyController,
  type AsciifyController,
} from 'asciify-engine/angular';
import { odometer } from 'asciify-engine/components';

@Component({
  selector: 'app-landing-hero',
  standalone: true,
  template: `
    <section #heroHost style="min-height: 80vh; position: relative; display: grid; place-items: center;">
      <h1>Angular + Asciify Engine</h1>
      <p>Active nodes: <span #metricHost></span></p>
    </section>
    <canvas #fieldCanvas style="width: 100%; height: 360px;"></canvas>
  `,
})
export class LandingHeroComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  private readonly heroHost = viewChild<ElementRef<HTMLElement>>('heroHost');
  private readonly metricHost = viewChild<ElementRef<HTMLElement>>('metricHost');
  private readonly fieldCanvas = viewChild<ElementRef<HTMLCanvasElement>>('fieldCanvas');

  readonly finish = signal<'hybrid' | 'mercury' | 'grain'>('hybrid');
  readonly activeNodes = signal(12480);

  private heroCtrl?: ReturnType<typeof createAsciiHeroController>;
  private fieldCtrl?: ReturnType<typeof createAsciiFieldController>;
  private metricCtrl?: AsciifyController<{ value: number }, ReturnType<typeof odometer>>;

  constructor() {
    effect(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const el = this.heroHost();
      const opts = {
        preset: 'shaderArcs' as const,
        finish: this.finish(),
        palette: 'thermal-violet',
        hover: 'liquid-glass' as const,
        click: 'gold-bloom' as const,
        autoClear: true,
      };
      if (!el) return;
      if (!this.heroCtrl) {
        this.heroCtrl = createAsciiHeroController(el, opts, {
          ngZone: this.ngZone,
          destroyRef: this.destroyRef,
        });
      } else {
        this.heroCtrl.update(opts);
      }
    });

    effect(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const el = this.metricHost();
      if (!el) return;
      if (!this.metricCtrl) {
        this.metricCtrl = createAsciifyController(odometer, el, { value: this.activeNodes() }, {
          ngZone: this.ngZone,
          destroyRef: this.destroyRef,
        });
      } else {
        this.metricCtrl.update({ value: this.activeNodes() });
      }
    });

    effect(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const canvas = this.fieldCanvas();
      if (!canvas || this.fieldCtrl) return;
      this.fieldCtrl = createAsciiFieldController(
        canvas,
        {
          scene: 'caustics',
          mark: 'braille',
          cellSize: 10,
          hover: 'fluid',
          click: 'ring',
        },
        { ngZone: this.ngZone, destroyRef: this.destroyRef },
      );
    });
  }
}
```

> **Angular 16 (`@ViewChild` / `AfterViewInit`):** Call `this.bgCtrl = createAsciiBackgroundController(this.hostRef, { preset: 'shaderArcs', finish: 'hybrid', hover: 'liquid-glass', click: 'gold-bloom' }, { ngZone: this.ngZone, destroyRef: this.destroyRef })` inside `ngAfterViewInit()` guarded by `isPlatformBrowser(this.platformId)`, and call `this.bgCtrl?.update(nextOptions)` on `@Input()` changes.

### Standard Web Components (`asciify-engine/elements` & CDN `asciify-engine/elements/auto`)

Call `registerAsciifyElements()` from the standalone **`asciify-engine/elements`** entry point once on the client (idempotent, SSR-safe, zero framework deps; also re-exported from `/angular` and `/astro`) to define `<ascii-background>`, `<ascii-hero>`, and `<ascii-field>` (or pass a custom prefix like `registerAsciifyElements('brand')`):

```ts
// main.ts (HTMX, Rails, Laravel, Lit, Angular, Astro, or plain HTML)
import { registerAsciifyElements } from 'asciify-engine/elements';

registerAsciifyElements();
```

**Zero-JS / No-Bundler CDN Auto-Define (`asciify-engine/elements/auto`):**

```html
<script type="module" src="https://esm.sh/asciify-engine/elements/auto"></script>
```

**In Angular with `CUSTOM_ELEMENTS_SCHEMA`:**

```ts
import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { registerAsciifyElements } from 'asciify-engine/elements';

registerAsciifyElements();

@Component({
  selector: 'app-wc-hero',
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <ascii-hero
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      hover="liquid-glass"
      click="gold-bloom"
      auto-clear
      style="display: grid; place-items: center; min-height: 75vh;"
    >
      <h1>Standard Custom Elements in Angular</h1>
    </ascii-hero>
  `,
})
export class WebComponentHeroComponent {}
```

**In plain HTML, HTMX, Rails, Laravel, or Lit:**

```html
<ascii-hero
  preset="shaderPrism"
  finish="hybrid"
  palette="thermal-prism"
  hover="liquid-glass"
  click="gold-bloom"
  auto-clear
  style="display: grid; place-items: center; min-height: 70vh;"
>
  <h1>Works in any HTML template</h1>
</ascii-hero>

<ascii-background
  preset="topographic"
  finish="ascii"
  palette="obsidian"
  hover="lantern"
  click="ring"
  style="display: block; min-height: 300px;"
></ascii-background>

<ascii-field
  source="/portrait.jpg"
  mark="octant"
  cell-size="8"
  hover="liquid-glass"
  click="ink-drop"
  style="display: block; width: 100%; height: 420px;"
></ascii-field>

<script type="module">
  import { registerAsciifyElements } from 'asciify-engine/elements';
  registerAsciifyElements();
</script>
```

- Kebab-case attributes (`preset`, `finish`, `palette`, `charset`, `mark`, `hover`, `click`, `cell-size`, `speed`, `auto-clear`, `source`, `frame`, `fps`, `time`, `seed`) sync live via `attributeChangedCallback`.
- For non-string inputs (custom `defineBackground()`, `defineHover()`, `defineClick()`, `hoverOptions`, `clickOptions`, `post`, `audio`, or `clear` elements), assign the matching camelCase JS property directly on the element.
- `disconnectedCallback()` automatically destroys the GPU handle, so HTMX swaps, Turbo Drive visits, and Lit template updates never leak WebGL resources.
- Existing `<asciify-background>` (`defineAsciifyBackground` in `asciify-engine/backgrounds` / `/kit`) and `<asciify-field>` (`defineAsciifyField` in `asciify-engine/field`) remain fully supported and backward-compatible.

---

## 5. Astro (`asciify-engine/astro`)

`asciify-engine/astro` is a dedicated, **zero-dependency**, **100% SSR-safe** Astro entry point (zero Astro package imports, zero React/Vue/Svelte client framework runtime). It pairs type-checked `.astro` server frontmatter attribute helpers with automatic **Astro View Transitions (`<ClientRouter />` / `<ViewTransitions />`)** lifecycle management, `transition:persist` zero-flicker preservation, View-Transitions-safe imperative mounts for all **25** kit components, and direct `registerAsciifyElements()` + `preloadBackground()` re-exports.

### Zero-Framework `.astro` Frontmatter Helpers + `initAsciifyAstro()`

Spread `astroHeroAttrs(...)`, `astroBackgroundAttrs(...)`, or `astroFieldAttrs(...)` directly onto native HTML elements in your `.astro` template for full TypeScript autocomplete during SSR, then call `initAsciifyAstro()` once in a `<script>` tag (idempotent per document):

```astro
---
// src/pages/index.astro — zero React/Vue/Svelte client JS
import {
  astroHeroAttrs,
  astroBackgroundAttrs,
  astroFieldAttrs,
} from 'asciify-engine/astro';

const heroAttrs = astroHeroAttrs({
  preset: 'shaderArcs',
  finish: 'hybrid',
  palette: 'thermal-violet',
  hover: 'fluid',
  click: 'gold-bloom',
  autoClear: true,
});

const cardBgAttrs = astroBackgroundAttrs({
  preset: 'halo',
  finish: 'ascii',
  hover: 'lantern',
  click: 'ring',
});

const fieldAttrs = astroFieldAttrs({
  scene: 'halo',
  mark: 'braille',
  hover: 'fluid',
  cellSize: 10,
});
---

<section {...heroAttrs} style="min-height: 80vh; display: grid; place-items: center;">
  <h1>Zero-framework Astro ASCII hero.</h1>
</section>

<div {...cardBgAttrs} style="min-height: 280px; position: relative;" />

<canvas {...fieldAttrs} style="width: 100%; height: 360px;" />

<script>
  import { initAsciifyAstro } from 'asciify-engine/astro';
  initAsciifyAstro();
</script>
```

- `astroHeroAttrs`, `astroBackgroundAttrs`, and `astroFieldAttrs` run strictly on the server during `.astro` rendering and serialize typed `data-asciify-*` attributes (accepting all unified options: `preset`, `finish`, `palette`, `charset`, `mark`, `hover`, `click`, `cellSize`, `speed`, `autoClear`, `source`, `scene`, `frame`, `fps`, `time`, `seed`, etc.).
- `initAsciifyAstro()` hydrates every marked node on initial load and is safe to call from shared layouts or multiple pages (idempotent per `document`). Use `hydrateAsciifyAstro(root?, options?)` if you dynamically inject HTML fragments (for example after an HTMX/fetch swap) and want to hydrate a subtree manually.

### Astro View Transitions (`<ClientRouter />` / `<ViewTransitions />`) & `transition:persist`

When `<ClientRouter />` (Astro 5+) or `<ViewTransitions />` (Astro 3–4) is enabled in your layout, `initAsciifyAstro()` automatically:

1. **Destroys** active GPU backgrounds and fields on `astro:before-swap` so soft navigations never leak WebGL2 contexts or listeners.
2. **Preserves** any element marked with `transition:persist` (keeping its live WebGL2 canvas, fluid simulation state, and clock running smoothly with zero flicker across route transitions).
3. **Rehydrates** newly swapped elements on `astro:page-load`.

```astro
---
// src/layouts/BaseLayout.astro
import { ClientRouter } from 'astro:transitions';
import { astroBackgroundAttrs } from 'asciify-engine/astro';

const shellBg = astroBackgroundAttrs({
  preset: 'shaderRibbon',
  finish: 'hybrid',
  palette: 'thermal-violet',
  hover: 'liquid-glass',
  click: 'gold-bloom',
});
---
<html lang="en">
  <head>
    <ClientRouter />
  </head>
  <body>
    <!-- Persists seamlessly across page navigations with zero WebGL2 flicker -->
    <div
      {...shellBg}
      transition:persist="global-ascii-bg"
      style="position: fixed; inset: 0; z-index: -1;"
    />

    <main>
      <slot />
    </main>

    <script>
      import { initAsciifyAstro, preloadBackground } from 'asciify-engine/astro';

      void preloadBackground('shaderArcs'); // optional: warm dynamic preset ahead of route swap
      initAsciifyAstro({
        viewTransitions: true,   // default: auto-cleanup on astro:before-swap + rehydrate on astro:page-load
        registerElements: false, // set true to also register <ascii-hero>, <ascii-background>, <ascii-field>
        elementPrefix: 'ascii',
      });
    </script>
  </body>
</html>
```

### Custom `defineBackground()` Presets in Astro

Register custom `defineBackground()` presets (any of the 5 modes: `paint`, `shader`, `simulation`, `source`, `scene`) directly in `initAsciifyAstro({ presets })` so server-rendered `astroHeroAttrs({ preset: 'myBrand' })` hydrates your custom preset seamlessly on every navigation:

```astro
---
// src/pages/brand.astro
import { astroHeroAttrs } from 'asciify-engine/astro';

const heroAttrs = astroHeroAttrs({
  preset: 'myBrand',
  finish: 'hybrid',
  mark: 'octant',
  palette: 'thermal-violet',
  hover: 'liquid-glass',
  click: 'gold-bloom',
  autoClear: true,
});
---

<section {...heroAttrs} style="min-height: 80vh; display: grid; place-items: center;">
  <h1>Custom shader preset in Astro.</h1>
</section>

<script>
  import { initAsciifyAstro } from 'asciify-engine/astro';
  import { defineBackground } from 'asciify-engine/backgrounds';

  const myBrand = defineBackground({
    id: 'myBrand',
    name: 'Brand Sonar',
    shader: `
      float d = length((uv - 0.5) * vec2(aspect, 1.0));
      tone = smoothstep(0.7, 1.0, sin(d * 36.0 - time * 1.4));
    `,
  });

  initAsciifyAstro({ presets: { myBrand } });
</script>
```

### Imperative `onAstroPageLoad` & View-Transitions-Safe Mounts (All 25 Kit Components)

For custom callbacks, runtime state, or any of the **25** catalog components (`silkVeil`, `wordmark`, `ditherImage`, `globe`, `decode`, `odometer`, `voiceOrb`, `waveTransition`, etc.), use `onAstroPageLoad(setup)` together with `mountAstroHero`, `mountAstroBackground`, `mountAstroField`, or `mountAsciifyAstro`. Each mount automatically calls `.destroy()` on `astro:before-swap` unless `persist: true` is passed or the host carries `transition:persist`:

```astro
---
// src/pages/showcase.astro
---
<section id="hero" style="min-height: 75vh; position: relative; display: grid; place-items: center;">
  <h1 id="headline">View-Transitions-safe imperative mounts</h1>
</section>

<figure id="veil-stage" style="position: relative; max-width: 720px;">
  <img src="/editorial.jpg" alt="Editorial portrait" />
</figure>

<div id="footer-mark" style="height: 180px;"></div>
<canvas id="octant-canvas" style="width: 100%; height: 320px;"></canvas>

<script>
  import {
    onAstroPageLoad,
    mountAstroHero,
    mountAstroBackground,
    mountAstroField,
    mountAsciifyAstro,
  } from 'asciify-engine/astro';
  import { silkVeil, wordmark, decode } from 'asciify-engine/components';

  onAstroPageLoad(() => {
    const heroEl = document.getElementById('hero');
    if (heroEl) {
      mountAstroHero(heroEl, {
        preset: 'shaderArcs',
        finish: 'hybrid',
        palette: 'thermal-violet',
        hover: 'liquid-glass',
        click: 'gold-bloom',
        autoClear: true,
      });
    }

    const headlineEl = document.getElementById('headline');
    if (headlineEl) {
      mountAsciifyAstro(headlineEl, decode, { scramble: true, settle: 'text' });
    }

    const veilEl = document.getElementById('veil-stage');
    if (veilEl) {
      mountAsciifyAstro(veilEl, silkVeil, {
        variant: 'lumen',
        mode: 'dots',
        contentAware: true,
        ambientBleed: true,
        hover: 'wake',
        click: 'ripple',
      });
    }

    const markEl = document.getElementById('footer-mark');
    if (markEl) {
      mountAsciifyAstro(markEl, wordmark, { text: 'asciify', assemble: 'scroll' });
    }

    const canvas = document.getElementById('octant-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      mountAstroField(canvas, {
        scene: 'caustics',
        mark: 'octant',
        cellSize: 8,
        hover: 'fluid',
        click: 'ring',
      });
    }
  });
</script>
```

> **Preserving an imperative mount across View Transitions:** Add `transition:persist` to the element in `.astro` markup (or pass `{ persist: true }` in the mount options for `mountAstroHero` / `mountAstroBackground` / `mountAstroField` / `mountAsciifyAstro`) to keep that GPU instance alive across `astro:before-swap`.

### Native Web Components Directly from `asciify-engine/astro`

Prefer declarative Custom Elements (`<ascii-hero>`, `<ascii-background>`, `<ascii-field>`) in `.astro` or MDX content? Import `registerAsciifyElements(prefix = 'ascii')` straight from `asciify-engine/astro` (or pass `initAsciifyAstro({ registerElements: true })`):

```astro
---
// src/pages/web-components.astro
---
<ascii-hero
  preset="shaderPrism"
  finish="hybrid"
  palette="thermal-prism"
  hover="liquid-glass"
  click="gold-bloom"
  auto-clear
  style="display: grid; place-items: center; min-height: 80vh;"
>
  <h1>Declarative Web Components in Astro</h1>
</ascii-hero>

<ascii-background
  preset="topographic"
  finish="ascii"
  palette="obsidian"
  hover="lantern"
  click="ring"
  style="display: block; min-height: 280px;"
></ascii-background>

<ascii-field
  scene="halo"
  mark="braille"
  cell-size="10"
  hover="fluid"
  click="ring"
  style="display: block; width: 100%; height: 340px;"
></ascii-field>

<script>
  import { registerAsciifyElements } from 'asciify-engine/astro';
  registerAsciifyElements(); // idempotent & SSR-safe; optional custom prefix e.g. registerAsciifyElements('brand')
</script>
```

- You can also combine `asciify-engine/astro` with React (`asciify-engine/react`), Vue (`asciify-engine/vue`), or Svelte (`asciify-engine/svelte`) islands (`client:visible`) whenever a page already ships interactive islands.

---

## 6. SolidJS & SolidStart (`asciify-engine/solid`)

`asciify-engine/solid` ships fine-grained reactive primitives (`createAsciiBackground`, `createAsciiField`, `createAsciify`), SolidJS JSX directives (`use:asciiHero`, `use:asciiBackground`, `use:asciiField`, `use:asciify`), drop-in components (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `<Asciify>`, `createAsciifyComponent`), and `preloadBackground` — SSR-safe for SolidStart with zero extra dependencies.

### Drop-in `<AsciiHero>`, `<AsciiBackground>` & `<AsciiField>`

```tsx
import { createSignal } from 'solid-js';
import { AsciiHero, AsciiBackground, AsciiField } from 'asciify-engine/solid';

export function SolidLandingHero() {
  const [finish, setFinish] = createSignal<'hybrid' | 'mercury' | 'grain'>('hybrid');

  return (
    <AsciiHero
      preset="shaderArcs"
      finish={finish()}
      palette="thermal-violet"
      hover="liquid-glass"
      click="gold-bloom"
      autoClear
      style={{ position: 'relative', 'min-height': '80vh', display: 'grid', 'place-items': 'center' }}
    >
      <h1>Living type behind every pixel.</h1>
      <button onClick={() => setFinish(f => (f === 'hybrid' ? 'mercury' : 'hybrid'))}>
        Toggle finish
      </button>
    </AsciiHero>
  );
}
```

### Fine-Grained Primitives (`createAsciiBackground`, `createAsciiField`, `createAsciify`) & Directives (`use:asciiHero`)

```tsx
import { createAsciify, asciiHero } from 'asciify-engine/solid';
import { silkVeil } from 'asciify-engine/components';

export function SolidSilkCard() {
  const { ref } = createAsciify(silkVeil, {
    mode: 'dots',
    contentAware: true,
    tint: 'auto',
    hover: 'wake',
    click: 'ripple',
    state: 'done',
  });

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%', height: '420px' }}>
      <img src="/portrait.webp" alt="Portrait" style={{ width: '100%', height: '100%', 'object-fit': 'cover' }} />
    </div>
  );
}

// Or attach directly via SolidJS directive:
void asciiHero;
export function DirectiveHero() {
  return (
    <section
      use:asciiHero={{ preset: 'topographic', finish: 'hybrid', palette: 'thermal-violet', hover: 'fluid', click: 'ring' }}
      style={{ position: 'relative', 'min-height': '70vh', display: 'grid', 'place-items': 'center' }}
    >
      <h1>Fine-grained SolidJS directive</h1>
    </section>
  );
}
```

---

## 7. Remotion, Hyperframes & Related Guides

### Remotion, Hyperframes, Motion Canvas & FFmpeg

Every framework adapter (`<AsciiHero>`, `<AsciiBackground>`, `<AsciiField>`, `use:asciiBackground`, `createAsciiBackgroundController`, `astroHeroAttrs` / `mountAstroHero`, `createAsciiBackground`, and `<ascii-background>`) accepts deterministic `frame`, `fps`, `time`, `seed`, `allowSoftware`, and `preserveDrawingBuffer`. Pair `enableVideoRenderMode()` + `preloadBackground()` from `asciify-engine/video` for Remotion Lambda, SwiftShader, Hyperframes, Motion Canvas, or pure-Node `renderBackgroundFrame()` pipelines.

- Full video guide: [video-frameworks.md](video-frameworks.md)
- Custom shaders, stateful 2D paint, `defineHover`/`defineClick`: [make-your-own.md](make-your-own.md)
- Per-cell live coding (Game of Life, audio visualizers, ASCII games): [live.md](live.md)
- Multi-layer ASCII canvas editor & timelines: [canvas.md](canvas.md)
- All 25 catalog components & 27 shadcn items: [components.md](components.md) and [kit.md](kit.md)
- All 25 curated backgrounds index: [backgrounds-index.md](backgrounds-index.md)
- Project integration & lifecycle checklist: [project-integration.md](project-integration.md) and [applying-asciify.md](applying-asciify.md#10-checklist-before-you-finish)
