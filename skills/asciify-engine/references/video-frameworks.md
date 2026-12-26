# Programmatic Video & Motion Graphics (Remotion, Hyperframes, Motion Canvas, FFmpeg, Three.js)

`asciify-engine` v5.7.0 makes every WebGL2 background, glyph field, React/Vue/Svelte/Angular/Astro/Solid component, custom shader, and pure-Node renderer **100% frame-deterministic** with zero `requestAnimationFrame` drift, zero Frame-0 blank flashes (`preloadBackground`, `preloadFieldShaders`), scroll-linked scrubbing (`bindScroll`), and native headless Chrome / SwiftShader / Remotion Lambda support.

Use `asciify-engine/video` for browser/headless video drivers, `asciify-engine/react` for Remotion JSX, `asciify-engine/headless` for zero-browser Node/Edge rendering, and `asciify-engine bg` for direct CLI MP4/PNG/FFmpeg output.

> **Method unit clarity (`renderFrameAt` vs `renderFrameIndex`)**:
> - On `GlyphField` (`/field`) and `BackgroundHandle` (`/backgrounds`), `seek(seconds)` and `renderFrame(seconds?)` (alias `renderFrameAt(seconds)`) accept an explicit timestamp in **seconds**.
> - On `VideoBackgroundHandle` and `VideoFieldHandle` (`createVideoBackground` / `createVideoField` from `asciify-engine/video`), `renderFrame(frameIndex)` (alias `renderFrameIndex(frameIndex)`) accepts a **0-based frame index** (converted via `frame / fps + offsetSeconds`), while `seek(seconds)` accepts **seconds**.

## 1. Remotion (3-Line Component)

Pass Remotion's `frame` and `fps` directly to `<AsciiBackground>`, `<AsciiHero>`, or `<AsciiField>`. When `frame` or `time` is set, internal `rAF` auto-advance is disabled, `uClock` is driven strictly from `frame / fps + seedOffset(seed)`, `preserveDrawingBuffer` is automatically enabled, and `useLayoutEffect` seeks synchronously before Remotion captures the screenshot.

```tsx
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { AsciiBackground } from 'asciify-engine/react';
import { shaderArcs } from 'asciify-engine/backgrounds';

export const AsciiScene = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AsciiBackground
      preset={shaderArcs}
      finish="hybrid"
      palette="thermal-violet"
      frame={frame}
      fps={fps}
      seed={42}
      style={{ width: '100%', height: '100%' }}
    />
  );
};
```

### Zero Frame-0 Blank Flash (`preloadBackground` + `delayRender`)

Passing an imported preset object (`preset={shaderArcs}`) mounts synchronously on Frame 0. When choosing a preset dynamically by string name (`preset="shaderArcs"`), preload it with `preloadBackground()` and Remotion's `delayRender()` / `continueRender()` so Frame 0 is never blank:

```tsx
import { useEffect, useState } from 'react';
import { continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion';
import { AsciiBackground, preloadBackground } from 'asciify-engine/react';
import { enableVideoRenderMode } from 'asciify-engine/video';

enableVideoRenderMode(); // once at composition entry (Lambda / SwiftShader safe)

export const DynamicPresetScene = ({ presetName = 'shaderArcs' }: { presetName?: string }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [handle] = useState(() => delayRender(`preload:${presetName}`));

  useEffect(() => {
    preloadBackground(presetName).finally(() => continueRender(handle));
  }, [presetName, handle]);

  return <AsciiBackground preset={presetName} finish="mercury" frame={frame} fps={fps} seed={7} />;
};
```

## 2. Remotion Lambda & Headless Chrome SwiftShader

By default in live websites, Asciify refuses software WebGL2 renderers (`SwiftShader`, `llvmpipe`) so background animations do not starve slow laptops, and scales resolution down if frames drop below 24 fps. Inside headless video renderers (Remotion Lambda, Playwright, Puppeteer, CI), call `enableVideoRenderMode()` once at startup:

```ts
import { enableVideoRenderMode } from 'asciify-engine/video';

enableVideoRenderMode();
// Equivalent to:
// setRenderMode({
//   allowSoftware: true,              // enable SwiftShader / llvmpipe / Remotion Lambda WebGL2
//   preserveDrawingBuffer: true,      // guarantee toDataURL() / drawImage() / screenshot readback
//   disableAdaptiveDegradation: true, // lock 1.0x full resolution with zero dynamic downscaling
// });
```

You can also enable `allowSoftware: true` and `preserveDrawingBuffer: true` per instance on `<AsciiBackground>`, `<AsciiHero>`, `<AsciiField>`, `background()`, and `mountGlyphField()`.

## 3. Hyperframes, Motion Canvas & Puppeteer (`asciify-engine/video`)

`asciify-engine/video` has zero React or framework dependencies. Use `createVideoBackground()`, `createVideoField()`, `createDeterministicClock()`, and `renderVideoFrameSequence()` to drive frame-accurate captures in Hyperframes, Motion Canvas, Playwright, or Puppeteer:

```ts
import {
  enableVideoRenderMode,
  preloadBackground,
  createVideoBackground,
  renderVideoFrameSequence,
} from 'asciify-engine/video';

enableVideoRenderMode();
const preset = await preloadBackground('shaderPrism');

const bg = createVideoBackground(containerEl, preset, {
  fps: 30,
  seed: 42,
  finish: 'hybrid',
  palette: 'thermal-prism',
});

await renderVideoFrameSequence({
  frames: 150,
  fps: 30,
  target: bg,
  onFrame: async ({ frame, time, progress, toDataUrl }) => {
    const pngDataUrl = toDataUrl('image/png');
    await saveFrame(frame, pngDataUrl); // or await page.screenshot(...)
  },
});

bg.destroy();
```

### Pure Clock Helpers

```ts
import { createDeterministicClock, frameToTime } from 'asciify-engine/video';

const clock = createDeterministicClock({ fps: 30, durationInFrames: 150, seed: 42 });
clock.timeAt(0);        // deterministic start time in seconds
clock.timeAt(75);       // exact midpoint time in seconds
clock.progressAt(75);   // 0.5033... normalized [0..1]
frameToTime(45, 30);    // 1.5
```

## 4. Three.js / React Three Fiber Deterministic Capture

Pair `createVideoField()` with a Three.js `WebGLRenderer` (set `preserveDrawingBuffer: true` or call `field.renderFrame()` immediately after `renderer.render()`):

```ts
import { enableVideoRenderMode, createVideoField, renderVideoFrameSequence } from 'asciify-engine/video';

enableVideoRenderMode();
const vf = createVideoField(outputCanvas, {
  source: renderer.domElement,
  live: true,
  sample: 'shape',
  cellSize: 8,
  fps: 30,
  seed: 1,
});

await renderVideoFrameSequence({
  frames: 120,
  fps: 30,
  target: vf,
  render: (frame, time) => {
    mesh.rotation.y = time * 1.2;
    renderer.render(scene, camera);
    vf.renderFrame(frame);
  },
  onFrame: async ({ frame, toDataUrl }) => {
    await writePng(frame, toDataUrl('image/png'));
  },
});

vf.destroy();
```

## 5. Pure-Node / Edge / Serverless (Zero Browser, Zero WebGL)

When you cannot spin up Chromium or WebGL2 (CI pipelines, Cloudflare Workers, API routes, serverless video workers), render any of the **25 curated backgrounds** deterministically in pure JavaScript via `asciify-engine/headless`:

```ts
import { writeFileSync } from 'node:fs';
import {
  renderBackgroundFrame,
  ditherPixels,
  encodePng,
  encodeGif,
} from 'asciify-engine/headless';

// Render a 1080p PNG frame directly (zero browser, zero native addons)
const pngBytes = renderBackgroundFrame('shaderArcs', {
  width: 1920,
  height: 1080,
  frame: 30,
  fps: 30,
  seed: 42,
  finish: 'hybrid',
  palette: 'thermal-violet',
  format: 'png',
});
writeFileSync('frame-0030.png', pngBytes);

// Or render raw RGBA, apply OKLab Atkinson dithering, and encode an APNG or GIF loop
const frames = Array.from({ length: 24 }, (_, frame) => {
  const rgba = renderBackgroundFrame('shaderRibbon', {
    width: 640,
    height: 360,
    frame,
    fps: 24,
    seed: 7,
    finish: 'gradient',
    format: 'rgba',
  });
  ditherPixels(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), 640, 360, {
    algorithm: 'atkinson',
    palette: 'custom',
    colors: ['#0b0b0a', '#5b4bd1', '#f4f3ef'],
    scale: 1,
    amount: 1,
    threshold: 0.5,
    motion: 'none',
    speed: 0,
    direction: 45,
    colorSpace: 'oklab',
    linear: true,
    serpentine: true,
  });
  return { data: rgba, width: 640, height: 360 };
});

const delays = frames.map(() => Math.round(1000 / 24));
writeFileSync('loop.png', encodePng(frames, delays, true));          // animated APNG
writeFileSync('loop.gif', await encodeGif(frames, delays, true));    // animated GIF
```

`renderBackgroundFrame()` supports all 25 presets (`BACKGROUND_FRAME_PRESETS`), all 11 finishes, all 31 `CHARACTER_SETS`, optional `ditherAlgorithm` (all 19 OKLab dither engines), and 6 output formats: `'grid' | 'rgba' | 'png' | 'svg' | 'text' | 'ansi'`.

## 6. CLI Generative Video & FFmpeg Frame Sequences

Generate deterministic background videos, numbered PNG sequences, or raw RGBA pipes straight from the terminal (uses `ffmpeg` for `.mp4`/`.webm` output):

```bash
# Direct deterministic MP4 (1080p, 30 fps, 5 seconds)
npx asciify-engine bg shaderArcs --fps 30 --frames 150 --width 1920 --height 1080 --seed 42 --finish hybrid -o out.mp4

# Numbered PNG frame sequence for Remotion, After Effects, or DaVinci Resolve
npx asciify-engine bg shaderPrism --fps 30 --frames 60 --width 1280 --height 720 --seed 7 -o 'frames/frame-%04d.png'

# Single deterministic still frame at t = 2.5s with OKLab Atkinson dithering
npx asciify-engine bg shaderTopo --time 2.5 --seed 12 --width 1280 --height 720 --dither atkinson -o hero.png

# Zero-disk-IO raw RGBA stream piped directly into FFmpeg
npx asciify-engine bg shaderRibbon --fps 30 --frames 90 --width 1280 --height 720 -f raw-rgba | ffmpeg -f rawvideo -pix_fmt rgba -s 1280x720 -r 30 -i - -c:v libx264 -pix_fmt yuv420p out.mp4
```

See [cli.md](cli.md) for all `bg` options (`--palette`, `--finish`, `--charset`, `--dither`, `--seed`, `--time`, `--fps`, `--frames`, `--width`, `--height` up to `8192` px, `bg --cols` / `--rows`, `bg --speed`, `-f`, `-o`).
