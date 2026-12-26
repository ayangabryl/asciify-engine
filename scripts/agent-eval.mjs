#!/usr/bin/env node
/**
 * Reproducible Blind 13-Task AI Agent Eval Harness for `asciify-engine` v5.7.0.
 *
 * Evaluates 13 real-world end-to-end coding tasks against the built `dist/`,
 * `engine/python/`, and `skills/asciify-engine/SKILL.md` using zero extra
 * dependencies:
 *   1. Next.js / React Hero + Custom Hover & Click (`tsc --strict`)
 *   2. Remotion 30fps Deterministic Video (`tsc --strict`)
 *   3. CLI Generative Video / Frame Render (`dist/cli.js bg` -> PNG)
 *   4. Bespoke Game of Life Live Cell Program (`dist/live.js`)
 *   5. Headless OKLab Dithering + Palette + Unicode 16.0 Octants (`dist/headless.js`)
 *   6. Multi-Layer `AsciiCanvas` Editor incl. CJK & Box-Drawing (`dist/canvas.js`)
 *   7. Vue 3 / Nuxt Hero (`asciify-engine/vue` + `dist/vue.d.ts`)
 *   8. Svelte 5 Action Hero (`asciify-engine/svelte` + `dist/svelte.d.ts` + lifecycle)
 *   9. Angular 19 Zoneless Controller + Web Components (`dist/angular.d.ts` + NgZone/DestroyRef)
 *  10. Pure-Python 5.7.0 Octants + OKLab Dither + `AsciiCanvas` (`engine/python`)
 *  11. Astro View Transitions & Zero-JS Frontmatter (`asciify-engine/astro` + `dist/astro.d.ts` + Node SSR)
 *  12. SolidJS (`asciify-engine/solid`) + Standalone Web Components (`asciify-engine/elements` & `/elements/auto`)
 *  13. Real `generateComponentCode()` Compilation Across `shadcn`, `react`, `vue`, `svelte`, `angular`, `astro`, `solid`
 *
 * Exits with code 0 iff 13/13 tasks PASS; non-zero otherwise.
 */

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ENGINE_ROOT = resolve(__dirname, '..');
const DIST_DIR = join(ENGINE_ROOT, 'dist');
const SKILL_MD_PATH = join(ENGINE_ROOT, 'skills', 'asciify-engine', 'SKILL.md');
const TSC_BIN = join(ENGINE_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const PYTHON_VENV = resolve(ENGINE_ROOT, '..', 'python', '.venv', 'bin', 'python3');
const PYTHON_SRC = join(ENGINE_ROOT, 'python', 'src');

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function execFileAsync(cmd, args, options = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(cmd, args, { maxBuffer: 16 * 1024 * 1024, timeout: 60_000, ...options }, (err, stdout, stderr) => {
      if (err) {
        const out = [stdout, stderr].filter(Boolean).join('\n').trim();
        rejectPromise(new Error(out || `${cmd} failed (${err.code ?? 'err'}): ${err.message}`));
        return;
      }
      resolvePromise({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
    });
  });
}

async function importDist(relPath) {
  const fullPath = join(DIST_DIR, relPath);
  assert(existsSync(fullPath), `Missing built artifact dist/${relPath} — run \`npm run build\` first.`);
  return import(pathToFileURL(fullPath).href);
}

async function compileStrictTs(tmpRoot, taskKey, fileName, sourceCode, extraFiles = {}, extraCompilerOptions = {}) {
  assert(existsSync(TSC_BIN), `TypeScript compiler not found at ${TSC_BIN}`);
  const taskDir = join(tmpRoot, taskKey);
  await mkdir(taskDir, { recursive: true });
  await writeFile(join(taskDir, fileName), sourceCode, 'utf8');
  for (const [name, content] of Object.entries(extraFiles)) {
    const dest = join(taskDir, name);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, content, 'utf8');
  }

  const { paths: extraPaths, ...restCompilerOptions } = extraCompilerOptions;
  const tsconfig = {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      lib: ['ES2022', 'DOM', 'DOM.Iterable'],
      baseUrl: '.',
      ...restCompilerOptions,
      paths: {
        'asciify-engine': [join(DIST_DIR, 'index.d.ts')],
        'asciify-engine/elements/auto': [join(DIST_DIR, 'elements-auto.d.ts')],
        'asciify-engine/*': [join(DIST_DIR, '*.d.ts')],
        ...(extraPaths ?? {}),
      },
    },
    include: [fileName, ...Object.keys(extraFiles)],
  };
  const tsconfigPath = join(taskDir, 'tsconfig.json');
  await writeFile(tsconfigPath, JSON.stringify(tsconfig, null, 2), 'utf8');

  await execFileAsync(process.execPath, [TSC_BIN, '--project', tsconfigPath, '--pretty', 'false'], {
    cwd: taskDir,
  });
}

function makeGradientRgba(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = Math.round((x / Math.max(1, width - 1)) * 255);
      data[i + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      data[i + 2] = Math.round((((x + y) / Math.max(1, width + height - 2))) * 255);
      data[i + 3] = 255;
    }
  }
  return data;
}

function makeMockHostElement() {
  const styles = new Map();
  return {
    tagName: 'SECTION',
    style: {
      getPropertyValue(name) {
        return styles.get(name) ?? '';
      },
      setProperty(name, value) {
        styles.set(name, String(value));
      },
      removeProperty(name) {
        styles.delete(name);
      },
    },
    dataset: {},
    querySelector() {
      return null;
    },
  };
}

function makeMockPreset() {
  const events = { mounts: 0, updates: 0, seeks: 0, destroys: 0 };
  const preset = {
    id: 'eval-mock-preset',
    name: 'Eval Mock Preset',
    description: 'Headless lifecycle verification preset',
    cellSize: 8,
    speed: 1,
    cursor: false,
    mount() {
      events.mounts++;
      return {
        canvas: { style: {}, offsetWidth: 100 },
        field: null,
        refresh() {
          events.updates++;
        },
        pause() {},
        play() {},
        seek() {
          events.seeks++;
        },
        renderFrame() {
          events.seeks++;
        },
        destroy() {
          events.destroys++;
        },
      };
    },
  };
  return { preset, events };
}

function hexToRgbTuple(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ].join(',');
}

function hasUnicode16OctantOrBlock(text) {
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (
      (cp >= 0x1cd00 && cp <= 0x1cde5) || // Symbols for Legacy Computing Supplement (Unicode 16.0 Octants)
      (cp >= 0x1cea0 && cp <= 0x1ceaf) ||
      (cp >= 0x1fb80 && cp <= 0x1fbe7) ||
      (cp >= 0x2580 && cp <= 0x259f)
    ) {
      return true;
    }
  }
  return false;
}

async function main() {
  const tmpRoot = await mkdtemp(join(tmpdir(), 'asciify-agent-eval-'));
  const startedAll = performance.now();

  try {
    // Symlink node_modules so `tsc` inside tmpRoot resolves React, Vue, and @types cleanly.
    const engineNodeModules = join(ENGINE_ROOT, 'node_modules');
    if (existsSync(engineNodeModules)) {
      await symlink(engineNodeModules, join(tmpRoot, 'node_modules'), 'dir');
    }

    // Verify SKILL.md exists and is readable.
    assert(existsSync(SKILL_MD_PATH), `Missing skill doc at ${SKILL_MD_PATH}`);
    const skillMd = await readFile(SKILL_MD_PATH, 'utf8');
    assert(skillMd.includes('asciify-engine'), 'SKILL.md appears empty or invalid.');

    const mcp = await importDist('mcp.js');

    const tasks = [
      {
        id: 1,
        name: 'Next.js / React Hero + Custom Hover & Click',
        async run() {
          const rec = mcp.recommendAsciify({
            goal: 'Next.js React hero with custom hover and click effects',
            constraints: { framework: 'nextjs' },
          });
          assert(rec.recommendations.length === 3, 'Expected 3 recommendations');
          const recipe = mcp.findRecipe('custom-hover-effect');
          assert(recipe && recipe.code.includes('defineHover') && recipe.code.includes('defineClick'), 'Missing custom-hover-effect recipe');

          const reactTsx = `'use client';
import { AsciiHero } from 'asciify-engine/react';
import { defineClick, defineHover } from 'asciify-engine/backgrounds';

const brandHover = defineHover({
  name: 'brand-vortex',
  mode: 'vortex',
  radius: 0.28,
  strength: 0.9,
  color: '#38bdf8',
  tint: 0.55,
});

const brandClick = defineClick({
  name: 'brand-prism',
  mode: 'prism',
  speed: 1.15,
  strength: 1.1,
  color: '#f472b6',
  tint: 0.6,
});

export function LandingHero() {
  return (
    <AsciiHero
      preset="shaderArcs"
      finish="hybrid"
      palette="thermal-violet"
      hover={brandHover}
      click={brandClick}
      autoClear
      style={{ minHeight: '80vh' }}
    >
      <h1>Asciify v5.6</h1>
    </AsciiHero>
  );
}
`;
          const val = mcp.validateAsciify({ code: reactTsx });
          assert(val.valid && val.errors.length === 0, `validateAsciify failed: ${val.errors.join('; ')}`);

          await compileStrictTs(tmpRoot, 'task1-react', 'hero.tsx', reactTsx);
          return 'validate=0 errs, tsc --strict PASS';
        },
      },
      {
        id: 2,
        name: 'Remotion 30fps Deterministic Video',
        async run() {
          const rec = mcp.recommendAsciify({
            goal: '30fps deterministic Remotion ASCII background video',
            constraints: { video: true, framework: 'remotion' },
          });
          assert(
            rec.recommendations[0]?.id === 'remotion-video-background',
            `Expected remotion-video-background #1, got ${rec.recommendations[0]?.id}`,
          );

          const remotionCode = `import { useCurrentFrame, useVideoConfig } from 'remotion';
import { AsciiBackground, preloadBackground } from 'asciify-engine/react';
import { enableVideoRenderMode } from 'asciify-engine/video';
enableVideoRenderMode();
void preloadBackground('shaderArcs');
export function Scene() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <AsciiBackground preset="shaderArcs" finish="hybrid" frame={frame} fps={fps} seed={42} allowSoftware preserveDrawingBuffer />;
}`;
          const val = mcp.validateAsciify({ code: remotionCode });
          assert(val.valid && val.errors.length === 0, `Remotion validateAsciify failed: ${val.errors.join('; ')}`);

          const videoTs = `import {
  createDeterministicClock,
  createVideoBackground,
  enableVideoRenderMode,
  preloadBackground,
} from 'asciify-engine/video';

export async function renderDeterministicScene(host: HTMLElement): Promise<string> {
  enableVideoRenderMode();
  await preloadBackground('shaderArcs');
  const clock = createDeterministicClock({ fps: 30, durationInFrames: 90, seed: 42 });
  const bg = createVideoBackground(host, 'shaderArcs', {
    finish: 'hybrid',
    palette: 'thermal-violet',
    fps: clock.fps,
    seed: clock.seed,
  });
  bg.renderFrame(12);
  const url = bg.toDataUrl('image/png');
  bg.destroy();
  return url;
}
`;
          await compileStrictTs(tmpRoot, 'task2-remotion', 'video.ts', videoTs);
          return 'top=#1 remotion-video-background, tsc --strict PASS';
        },
      },
      {
        id: 3,
        name: 'CLI Generative Frame Render (`bg` -> PNG)',
        async run() {
          const cliPath = join(DIST_DIR, 'cli.js');
          assert(existsSync(cliPath), 'Missing dist/cli.js');
          const outPng = join(tmpRoot, 'shader-arcs-f12.png');
          await execFileAsync(process.execPath, [
            cliPath,
            'bg',
            'shaderArcs',
            '--frame', '12',
            '--fps', '30',
            '--width', '64',
            '--height', '36',
            '--seed', '42',
            '--finish', 'hybrid',
            '-f', 'png',
            '-o', outPng,
          ]);
          const bytes = await readFile(outPng);
          assert(bytes.byteLength > 64, `PNG unexpectedly small (${bytes.byteLength} bytes)`);
          const magic = Array.from(bytes.subarray(0, 8));
          assert(
            magic[0] === 0x89 && magic[1] === 0x50 && magic[2] === 0x4e && magic[3] === 0x47 &&
            magic[4] === 0x0d && magic[5] === 0x0a && magic[6] === 0x1a && magic[7] === 0x0a,
            `Invalid PNG magic header: ${magic.map(b => b.toString(16)).join(' ')}`,
          );
          return `PNG ${bytes.byteLength}B (89 50 4E 47)`;
        },
      },
      {
        id: 4,
        name: 'Bespoke Game of Life Live Cell Program',
        async run() {
          const rec = mcp.recommendAsciify({ goal: "Conway's Game of Life interactive ASCII live cell program" });
          assert(
            rec.recommendations[0]?.id === 'live-cell-program',
            `Expected live-cell-program #1, got ${rec.recommendations[0]?.id}`,
          );
          const live = await importDist('live.js');
          const glider = new Set(['1,0', '2,1', '0,2', '1,2', '2,2']);
          const frame = live.evaluateCellFrame(
            ({ x, y }) => (glider.has(`${x},${y}`) ? { char: '█', color: '#38bdf8' } : { char: '·', color: '#1e293b' }),
            16,
            8,
            { time: 0.5, frame: 15, fps: 30 },
          );
          const ansi = live.liveFrameToAnsi(frame);
          assert(typeof ansi === 'string' && ansi.length > 0, 'Empty ANSI output');
          assert(ansi.includes('\x1b['), 'Missing ANSI escape sequences');
          assert(ansi.includes('█'), 'Missing live glider cell glyphs');
          return `top=#1 live-cell-program, ANSI ${ansi.length} chars`;
        },
      },
      {
        id: 5,
        name: 'Headless OKLab Dithering + Palette + Octants',
        async run() {
          const headless = await importDist('headless.js');
          const rgba = makeGradientRgba(32, 24);
          const dithered = new Uint8ClampedArray(rgba);
          headless.ditherPixels(dithered, 32, 24, { algorithm: 'atkinson', palette: 'dracula' });

          const draculaSet = new Set(['#282a36', '#44475a', '#6272a4', '#bd93f9', '#f8f8f2'].map(hexToRgbTuple));
          const seenColors = new Set();
          for (let i = 0; i < dithered.length; i += 4) {
            const key = `${dithered[i]},${dithered[i + 1]},${dithered[i + 2]}`;
            assert(draculaSet.has(key), `Pixel RGB (${key}) outside Dracula OKLab palette`);
            seenColors.add(key);
          }
          assert(seenColors.size >= 2, `Expected multi-stop Dracula palette output, got ${seenColors.size} color(s)`);

          const asciiGrid = headless.toAsciiGrid(
            { data: rgba, width: 32, height: 24 },
            { columns: 20, dither: 'atkinson', palette: 'dracula', color: true },
          );
          assert(asciiGrid.lines.length > 0 && asciiGrid.colors && asciiGrid.colors.length > 0, 'toAsciiGrid dracula failed');

          const octantGrid = headless.toBlockGrid(
            { data: rgba, width: 32, height: 24 },
            { columns: 16, mode: 'octant', color: true },
          );
          const octantText = octantGrid.lines.join('\n');
          assert(octantGrid.lines.length > 0 && octantGrid.colors && octantGrid.colors.length > 0, 'toBlockGrid octant missing colors');
          assert(hasUnicode16OctantOrBlock(octantText), 'toBlockGrid(mode="octant") produced no octant/block glyphs');
          return `Dracula ${seenColors.size}/5 stops, octant ${octantGrid.columns}x${octantGrid.rows}`;
        },
      },
      {
        id: 6,
        name: 'Multi-Layer AsciiCanvas Editor (CJK & Box-Drawing)',
        async run() {
          const canvasMod = await importDist('canvas.js');
          const canvas = canvasMod.createAsciiCanvas(28, 10);
          canvas.drawRect(0, 0, 28, 10, { border: 'rounded', fg: '#38bdf8' });
          const fx = canvas.addLayer({ name: 'fx', opacity: 0.9 });
          canvas.setActiveLayer(fx.id);
          canvas.drawText(2, 2, '世界AB', { fg: '#f472b6' });

          const clonedText = canvas.clone().toText();
          assert(clonedText.includes('╭') && clonedText.includes('╮') && clonedText.includes('╰') && clonedText.includes('╯'), 'Rounded border corners missing');
          assert(clonedText.includes('世界AB'), 'CJK text "世界AB" did not survive .clone().toText()');

          // Also verify direct (0, 0) CJK placement survives clone cleanly.
          const cjkDirect = canvasMod.createAsciiCanvas(12, 3);
          cjkDirect.drawText(0, 0, '世界AB');
          assert(cjkDirect.clone().toText().startsWith('世界AB'), 'Direct (0,0) CJK text did not survive .clone().toText()');

          const ansi = canvas.toAnsi();
          assert(ansi.includes('\x1b[') && ansi.includes('世界AB'), 'Canvas toAnsi() invalid');
          return 'rounded corners + CJK "世界AB" survived clone + ANSI OK';
        },
      },
      {
        id: 7,
        name: 'Vue 3 / Nuxt Hero (`asciify-engine/vue`)',
        async run() {
          const codegen = mcp.generateBackgroundCode({ preset: 'shaderArcs', framework: 'vue' });
          assert(codegen.ok, `generateBackgroundCode(vue) failed: ${codegen.ok ? '' : codegen.error}`);
          assert(codegen.text.includes("from 'asciify-engine/vue'"), 'Vue codegen missing asciify-engine/vue import');
          assert(codegen.text.includes('<AsciiHero'), 'Vue codegen missing <AsciiHero>');

          const val = mcp.validateAsciify({ code: codegen.text });
          assert(val.valid && val.errors.length === 0, `Vue validateAsciify failed: ${val.errors.join('; ')}`);

          const vueDts = join(DIST_DIR, 'vue.d.ts');
          assert(existsSync(vueDts), 'dist/vue.d.ts not built yet — run `npm run build` after F1 completes');

          const vueTs = `import { h } from 'vue';
import { AsciiBackground, AsciiHero, useAsciiBackground } from 'asciify-engine/vue';

export function useHeroBinding() {
  return useAsciiBackground({
    preset: 'shaderArcs',
    finish: 'hybrid',
    palette: 'thermal-violet',
    hover: 'ripple',
    click: 'ring',
  });
}

export function renderHeroVNode() {
  return [
    h(AsciiHero, { preset: 'shaderArcs', finish: 'hybrid', autoClear: true }),
    h(AsciiBackground, { preset: 'shaderArcs', finish: 'grain' }),
  ];
}
`;
          await compileStrictTs(tmpRoot, 'task7-vue', 'hero.ts', vueTs);
          return 'codegen + validate + dist/vue.d.ts tsc --strict PASS';
        },
      },
      {
        id: 8,
        name: 'Svelte 5 Action Hero (`asciify-engine/svelte`)',
        async run() {
          const codegen = mcp.generateBackgroundCode({ preset: 'shaderPrism', framework: 'svelte' });
          assert(codegen.ok, `generateBackgroundCode(svelte) failed: ${codegen.ok ? '' : codegen.error}`);
          assert(codegen.text.includes("from 'asciify-engine/svelte'"), 'Svelte codegen missing asciify-engine/svelte import');
          assert(codegen.text.includes('use:asciiBackground'), 'Svelte codegen missing use:asciiBackground');

          const svelteDts = join(DIST_DIR, 'svelte.d.ts');
          assert(existsSync(svelteDts), 'dist/svelte.d.ts not built yet — run `npm run build` after F1 completes');

          const svelteTs = `import { asciiBackground, type ActionReturn, type SvelteAsciiBackgroundParams } from 'asciify-engine/svelte';

export function attachSvelteHero(node: HTMLElement): ActionReturn<SvelteAsciiBackgroundParams> {
  const action = asciiBackground(node, {
    preset: 'shaderPrism',
    finish: 'grain',
    palette: 'thermal-prism',
    hover: 'ripple',
    click: 'ring',
  });
  action.update?.({ preset: 'shaderPrism', finish: 'hybrid', speed: 1.5 });
  return action;
}
`;
          await compileStrictTs(tmpRoot, 'task8-svelte', 'hero.ts', svelteTs);

          const svelteMod = await importDist('svelte.js');
          const host = makeMockHostElement();
          const { preset, events } = makeMockPreset();
          const action = svelteMod.asciiBackground(host, { preset, finish: 'grain', hover: 'ripple' });
          assert(events.mounts === 1, `Expected 1 mount, got ${events.mounts}`);
          action.update?.({ preset, finish: 'hybrid', speed: 1.5 });
          assert(events.updates >= 1, `Expected >= 1 update, got ${events.updates}`);
          action.destroy?.();
          assert(events.destroys === 1, `Expected 1 destroy, got ${events.destroys}`);
          return 'codegen + tsc --strict + mount/update/destroy lifecycle PASS';
        },
      },
      {
        id: 9,
        name: 'Angular 19 Zoneless Controller + Web Components',
        async run() {
          const ngCode = mcp.generateBackgroundCode({ preset: 'halo', framework: 'angular' });
          assert(ngCode.ok, `generateBackgroundCode(angular) failed: ${ngCode.ok ? '' : ngCode.error}`);
          assert(ngCode.text.includes("from 'asciify-engine/angular'"), 'Angular codegen missing asciify-engine/angular import');
          assert(ngCode.text.includes('createAsciiBackgroundController'), 'Angular codegen missing createAsciiBackgroundController');

          const wcCode = mcp.generateBackgroundCode({ preset: 'halo', framework: 'web-components' });
          assert(wcCode.ok, `generateBackgroundCode(web-components) failed: ${wcCode.ok ? '' : wcCode.error}`);
          assert(wcCode.text.includes('registerAsciifyElements()'), 'Web Components codegen missing registerAsciifyElements()');
          assert(wcCode.text.includes('<ascii-background'), 'Web Components codegen missing <ascii-background>');

          const angularDts = join(DIST_DIR, 'angular.d.ts');
          assert(existsSync(angularDts), 'dist/angular.d.ts not built yet — run `npm run build` after F1 completes');

          const angularTs = `import {
  createAsciiBackgroundController,
  registerAsciifyElements,
  type DestroyRefLike,
  type ElementRefLike,
  type NgZoneLike,
} from 'asciify-engine/angular';

export function bootAngularHero(
  host: ElementRefLike<HTMLElement>,
  ngZone: NgZoneLike,
  destroyRef: DestroyRefLike,
) {
  registerAsciifyElements();
  const ctrl = createAsciiBackgroundController(
    host,
    { preset: 'halo', finish: 'silk', hover: 'lantern', click: 'ring' },
    { ngZone, destroyRef },
  );
  ctrl.update({ finish: 'hybrid', speed: 1.2 });
  return ctrl;
}
`;
          await compileStrictTs(tmpRoot, 'task9-angular', 'hero.ts', angularTs);

          const ngMod = await importDist('angular.js');
          const host = makeMockHostElement();
          const { preset, events } = makeMockPreset();
          let runOutsideCalls = 0;
          const ngZone = {
            runOutsideAngular(fn) {
              runOutsideCalls++;
              return fn();
            },
          };
          const destroyCallbacks = [];
          const destroyRef = {
            onDestroy(cb) {
              destroyCallbacks.push(cb);
              return () => {};
            },
          };

          const ctrl = ngMod.createAsciiBackgroundController(
            { nativeElement: host },
            { preset, finish: 'silk', hover: 'lantern' },
            { ngZone, destroyRef },
          );
          assert(runOutsideCalls >= 1, `Expected ngZone.runOutsideAngular to be called, got ${runOutsideCalls}`);
          assert(destroyCallbacks.length === 1, `Expected destroyRef.onDestroy registration, got ${destroyCallbacks.length}`);
          assert(events.mounts === 1, `Expected 1 mount, got ${events.mounts}`);

          ctrl.update({ finish: 'hybrid', speed: 1.25 });
          assert(events.updates >= 1, `Expected >= 1 update, got ${events.updates}`);
          destroyCallbacks[0]();
          assert(events.destroys === 1, `Expected destroyRef callback to destroy handle, got ${events.destroys}`);
          return `codegen + tsc --strict + runOutsideAngular(${runOutsideCalls}) + DestroyRef PASS`;
        },
      },
      {
        id: 10,
        name: 'Pure-Python 5.7.0 Octants + OKLab Dither + AsciiCanvas',
        async run() {
          const pythonBin = existsSync(PYTHON_VENV) ? PYTHON_VENV : 'python3';
          const pyScript = `
import json
import asciify_engine as ae

w, h = 32, 24
buf = bytearray(w * h * 4)
for y in range(h):
    for x in range(w):
        i = (y * w + x) * 4
        buf[i] = int(x * 255 / (w - 1))
        buf[i + 1] = int(y * 255 / (h - 1))
        buf[i + 2] = int(((x + y) * 255) / (w + h - 2))
        buf[i + 3] = 255

pixels = {"data": bytes(buf), "width": w, "height": h, "channels": 4}
octant_grid = ae.to_block_grid(pixels, cols=16, mode="octant", color=True)
octant_text = "\\n".join(octant_grid.lines)
assert len(octant_grid.lines) > 0 and octant_grid.colors, "octant grid missing lines/colors"
assert any(
    (0x1CD00 <= ord(ch) <= 0x1CDE5) or (0x2580 <= ord(ch) <= 0x259F)
    for ch in octant_text
), "no octant/block glyphs produced"

dithered = ae.dither_pixels(pixels, algorithm="atkinson", palette="sky-cobalt", color_space="oklab")
sky_stops = {
    (int(hx[1:3], 16), int(hx[3:5], 16), int(hx[5:7], 16))
    for hx in ae.SHADER_PALETTES["sky-cobalt"]
}
ddata = dithered["data"]
seen = set()
for i in range(0, len(ddata), 4):
    rgb = (ddata[i], ddata[i + 1], ddata[i + 2])
    assert rgb in sky_stops, f"pixel {rgb} outside sky-cobalt palette"
    seen.add(rgb)
assert len(seen) >= 2, f"expected >=2 palette stops, got {len(seen)}"

c = ae.create_ascii_canvas(16, 4)
c.draw_text(0, 0, "世界AB")
cloned = c.clone().to_text()
assert "世界AB" in cloned, f"CJK missing after clone: {cloned!r}"

print(json.dumps({
    "version": ae.__version__,
    "octant": f"{octant_grid.columns}x{octant_grid.rows}",
    "skyCobaltStops": len(seen),
    "cjk": True,
}))
`;
          const { stdout } = await execFileAsync(pythonBin, ['-c', pyScript], {
            env: {
              ...process.env,
              PYTHONPATH: process.env.PYTHONPATH ? `${PYTHON_SRC}:${process.env.PYTHONPATH}` : PYTHON_SRC,
            },
          });
          const parsed = JSON.parse(stdout.trim());
          assert(parsed.cjk === true && parsed.skyCobaltStops >= 2, 'Unexpected Python eval JSON result');
          return `v${parsed.version}, octant ${parsed.octant}, sky-cobalt ${parsed.skyCobaltStops}/5, CJK OK`;
        },
      },
      {
        id: 11,
        name: 'Astro View Transitions & Zero-JS Frontmatter (`asciify-engine/astro`)',
        async run() {
          const rec = mcp.recommendAsciify({
            goal: 'Astro 5 Starlight hero with View Transitions ClientRouter and zero client framework',
            constraints: { framework: 'astro' },
          });
          assert(
            rec.recommendations[0]?.id === 'astro-setup' && rec.recommendations[0]?.entry === 'asciify-engine/astro',
            `Expected astro-setup / asciify-engine/astro #1, got ${rec.recommendations[0]?.id} (${rec.recommendations[0]?.entry})`,
          );

          const codegen = mcp.generateBackgroundCode({
            preset: 'shaderArcs',
            framework: 'astro',
            finish: 'hybrid',
            hover: 'fluid',
            click: 'ripple',
          });
          assert(codegen.ok, `generateBackgroundCode(astro) failed: ${codegen.ok ? '' : codegen.error}`);
          assert(codegen.text.includes("from 'asciify-engine/astro'"), 'Astro codegen missing asciify-engine/astro import');
          assert(codegen.text.includes('astroHeroAttrs'), 'Astro codegen missing astroHeroAttrs');
          assert(codegen.text.includes('initAsciifyAstro'), 'Astro codegen missing initAsciifyAstro');

          const recipe = mcp.findRecipe('astro-setup');
          assert(
            recipe
              && recipe.code.includes('astroHeroAttrs')
              && recipe.code.includes('initAsciifyAstro')
              && recipe.code.includes('onAstroPageLoad')
              && recipe.code.includes('mountAstroHero')
              && recipe.code.includes('mountAsciifyAstro')
              && recipe.code.includes('registerAsciifyElements'),
            'Missing or incomplete astro-setup recipe',
          );

          const astroDts = join(DIST_DIR, 'astro.d.ts');
          assert(existsSync(astroDts), 'dist/astro.d.ts not built yet — run `npm run build` after Astro build completes');

          const astroTs = `import {
  astroBackgroundAttrs,
  astroHeroAttrs,
  initAsciifyAstro,
  mountAstroHero,
  onAstroPageLoad,
  registerAsciifyElements,
} from 'asciify-engine/astro';

export function buildAstroFrontmatterAttrs() {
  const heroAttrs = astroHeroAttrs({
    preset: 'shaderArcs',
    finish: 'hybrid',
    palette: 'thermal-violet',
    hover: 'fluid',
    click: 'ring',
    autoClear: true,
  });
  const bgAttrs = astroBackgroundAttrs({
    preset: 'shaderPrism',
    finish: 'grain',
    palette: 'thermal-prism',
    hover: 'ripple',
    click: 'ring',
  });
  return { heroAttrs, bgAttrs };
}

export function bootAstroClient(host: HTMLElement) {
  registerAsciifyElements();
  const stopInit = initAsciifyAstro();
  const stopPage = onAstroPageLoad(() => {
    const hero = mountAstroHero(host, {
      preset: 'shaderArcs',
      finish: 'hybrid',
      palette: 'thermal-violet',
      hover: 'fluid',
      click: 'ring',
      autoClear: true,
    });
    return () => {
      hero.destroy();
    };
  });
  return { stopInit, stopPage };
}
`;
          await compileStrictTs(tmpRoot, 'task11-astro', 'hero.ts', astroTs);

          // Execute pure-Node SSR attr helpers with NO DOM
          assert(typeof globalThis.document === 'undefined', 'Expected pure Node SSR environment with no DOM');
          const astroMod = await importDist('astro.js');

          const heroAttrs = astroMod.astroHeroAttrs({
            preset: 'shaderArcs',
            finish: 'hybrid',
            palette: 'thermal-violet',
            hover: 'fluid',
            click: 'ring',
            autoClear: true,
          });
          assert(
            heroAttrs['data-ascii-hero'] === 'shaderArcs',
            `Expected data-ascii-hero="shaderArcs", got ${JSON.stringify(heroAttrs['data-ascii-hero'])}`,
          );
          assert(
            typeof heroAttrs['data-ascii-options'] === 'string' && heroAttrs['data-ascii-options'].length > 0,
            `astroHeroAttrs missing data-ascii-options JSON: ${JSON.stringify(heroAttrs)}`,
          );
          const heroParsed = JSON.parse(heroAttrs['data-ascii-options']);
          assert(
            heroParsed.finish === 'hybrid' && heroParsed.palette === 'thermal-violet' && heroParsed.hover === 'fluid' && heroParsed.click === 'ring' && heroParsed.autoClear === true,
            `Unexpected astroHeroAttrs options payload: ${JSON.stringify(heroParsed)}`,
          );

          const bgAttrs = astroMod.astroBackgroundAttrs({
            preset: 'shaderPrism',
            finish: 'grain',
            palette: 'thermal-prism',
            hover: 'ripple',
            click: 'ring',
          });
          assert(
            bgAttrs['data-ascii-background'] === 'shaderPrism',
            `Expected data-ascii-background="shaderPrism", got ${JSON.stringify(bgAttrs['data-ascii-background'])}`,
          );
          assert(
            typeof bgAttrs['data-ascii-options'] === 'string' && bgAttrs['data-ascii-options'].length > 0,
            `astroBackgroundAttrs missing data-ascii-options JSON: ${JSON.stringify(bgAttrs)}`,
          );
          const bgParsed = JSON.parse(bgAttrs['data-ascii-options']);
          assert(
            bgParsed.finish === 'grain' && bgParsed.palette === 'thermal-prism' && bgParsed.hover === 'ripple' && bgParsed.click === 'ring',
            `Unexpected astroBackgroundAttrs options payload: ${JSON.stringify(bgParsed)}`,
          );

          return 'recommend+codegen+recipe + tsc --strict + pure-Node SSR attrs PASS';
        },
      },
      {
        id: 12,
        name: 'SolidJS (`asciify-engine/solid`) + Standalone Web Components (`/elements`)',
        async run() {
          const solidRec = mcp.recommendAsciify({
            goal: 'SolidStart interactive shader hero background',
            constraints: { framework: 'solid' },
          });
          assert(
            solidRec.recommendations[0]?.id === 'solid-setup' && solidRec.recommendations[0]?.entry === 'asciify-engine/solid',
            `Expected solid-setup / asciify-engine/solid #1, got ${solidRec.recommendations[0]?.id} (${solidRec.recommendations[0]?.entry})`,
          );

          const elemRec = mcp.recommendAsciify({
            goal: 'HTMX zero-build CDN Web Components custom element hero',
            constraints: { framework: 'elements' },
          });
          assert(
            elemRec.recommendations[0]?.id === 'elements-setup' && elemRec.recommendations[0]?.entry === 'asciify-engine/elements',
            `Expected elements-setup / asciify-engine/elements #1, got ${elemRec.recommendations[0]?.id} (${elemRec.recommendations[0]?.entry})`,
          );

          const solidBg = mcp.generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'solid' });
          assert(solidBg.ok && solidBg.text.includes("from 'asciify-engine/solid'") && solidBg.text.includes('<AsciiHero'), 'Solid background codegen invalid');

          const elemBg = mcp.generateBackgroundCode({ preset: 'halo', finish: 'silk', framework: 'elements' });
          assert(
            elemBg.ok
              && elemBg.text.includes("from 'asciify-engine/elements'")
              && elemBg.text.includes('https://esm.sh/asciify-engine/elements/auto'),
            'Elements background codegen invalid',
          );

          for (const dts of ['solid.d.ts', 'elements.d.ts', 'elements-auto.d.ts']) {
            assert(existsSync(join(DIST_DIR, dts)), `Missing dist/${dts} — run \`npm run build\` first`);
          }

          const solidTs = `import {
  AsciiBackground,
  AsciiHero,
  AsciiField,
  Asciify,
  asciiBackground,
  asciiHero,
  asciiField,
  asciify,
  createAsciiBackground,
  createAsciiField,
  createAsciify,
  createAsciifyComponent,
  preloadBackground,
} from 'asciify-engine/solid';
import {
  registerAsciifyElements,
  preloadBackground as preloadElementsBg,
  type AsciiBackgroundElement,
  type AsciiHeroElement,
  type AsciiFieldElement,
} from 'asciify-engine/elements';
import 'asciify-engine/elements/auto';
import { silkVeil } from 'asciify-engine/components';

export function verifySolidAndElements(el: HTMLElement) {
  registerAsciifyElements();
  void preloadBackground('shaderArcs');
  void preloadElementsBg('halo');
  const bg = createAsciiBackground({ preset: 'shaderArcs', finish: 'hybrid', hover: 'fluid', click: 'ring' });
  const field = createAsciiField({ scene: 'halo', mark: 'octant', cellSize: 8 });
  const veil = createAsciify(silkVeil, { mode: 'dots', contentAware: true, hover: 'wake', click: 'ripple', state: 'done' });
  const SilkComp = createAsciifyComponent(silkVeil);
  return {
    bg,
    field,
    veil,
    SilkComp,
    directives: [asciiBackground, asciiHero, asciiField, asciify],
    components: [AsciiBackground, AsciiHero, AsciiField, Asciify],
    typedEl: el as unknown as AsciiHeroElement | AsciiBackgroundElement | AsciiFieldElement,
  };
}
`;
          await compileStrictTs(tmpRoot, 'task12-solid-elements', 'solid-elements.ts', solidTs);

          // Runtime checks on dist/elements.js and dist/solid.js in pure Node (SSR safety + binding lifecycle)
          const elementsMod = await importDist('elements.js');
          assert(elementsMod.registerAsciifyElements() === false, 'registerAsciifyElements() should return false safely under Node SSR');
          assert(Array.isArray(elementsMod.BG_OBSERVED_ATTRIBUTES) && elementsMod.BG_OBSERVED_ATTRIBUTES.includes('preset'), 'Missing BG_OBSERVED_ATTRIBUTES');

          const solidMod = await importDist('solid.js');
          const host = makeMockHostElement();
          const events = { mounts: 0, updates: 0, destroys: 0 };
          const binding = solidMod.createAsciifyBinding(() => {
            events.mounts++;
            return {
              update() {
                events.updates++;
              },
              destroy() {
                events.destroys++;
              },
            };
          });
          binding.set({ finish: 'hybrid' });
          binding.attach(host);
          assert(events.mounts === 1, `Expected 1 Solid binding mount, got ${events.mounts}`);
          binding.set({ finish: 'silk' });
          assert(events.updates === 1, `Expected 1 Solid binding update, got ${events.updates}`);
          binding.detach();
          assert(events.destroys === 1, `Expected 1 Solid binding destroy, got ${events.destroys}`);

          return 'recommend+codegen + tsc --strict + SSR & binding lifecycle PASS';
        },
      },
      {
        id: 13,
        name: 'Real `generateComponentCode()` Compilation Across All Frameworks',
        async run() {
          const extractFence = (markdown, lang) => {
            const re = new RegExp('```' + lang + '\\n([\\s\\S]*?)\\n```');
            const m = re.exec(markdown);
            assert(m, `Missing \`\`\`${lang} code block`);
            return m[1];
          };

          const frameworks = ['shadcn', 'react', 'vue', 'svelte', 'angular', 'astro', 'solid'];
          const requiredOptionIds = ['morph-hero', 'image-accordion', 'dual-reality', 'ascii-compare', 'variable-copy', 'silk-veil', 'thinking', 'ascii-disintegrate'];

          // 1. Audit ALL 25 components x ALL 7 frameworks: ZERO `as never`, ZERO `{}` stubs, real `@/components/asciify/<slug>` shadcn imports
          for (const comp of mcp.MCP_COMPONENTS) {
            const slug = mcp.MCP_SHADCN_REGISTRY[comp.id];
            assert(slug, `Missing MCP_SHADCN_REGISTRY slug for ${comp.id}`);

            for (const fw of frameworks) {
              const res = mcp.generateComponentCode({ component: comp.id, framework: fw });
              assert(res.ok, `generateComponentCode(${comp.id}, ${fw}) failed: ${res.ok ? '' : res.error}`);
              assert(!res.text.includes('as never'), `Found forbidden \`as never\` cast in ${comp.id} (${fw})`);
              assert(!/options:\s*\{\s*\}/.test(res.text), `Found empty \`options: {}\` stub in ${comp.id} (${fw})`);

              if (fw === 'shadcn') {
                assert(res.text.includes(`https://asciify.org/r/${slug}.json`), `Missing shadcn URL for ${comp.id}`);
                assert(res.text.includes(`@/components/asciify/${slug}`), `Missing @/components/asciify/${slug} import for ${comp.id}`);
                assert(!res.text.includes("from 'asciify-engine/react'"), `shadcn codegen for ${comp.id} must not import raw asciify-engine/react`);
                assert(!res.text.includes('useAsciify('), `shadcn codegen for ${comp.id} must not emit raw useAsciify`);
              }
            }
          }

          // 2. Compile extracted code across React, Vue, Svelte, Angular, Astro, Solid, and shadcn with `tsc --strict`!
          const extraFiles = {
            'angular-stub.d.ts': `declare module '@angular/core' {
  export function Component(meta: Record<string, unknown>): ClassDecorator;
  export class ElementRef<T = HTMLElement> { nativeElement!: T; }
  export class NgZone { runOutsideAngular<T>(fn: () => T): T; }
  export class DestroyRef { onDestroy(cb: () => void): () => void; }
  export function afterNextRender(fn: () => void): void;
  export function inject<T>(token: new (...args: unknown[]) => T): T;
  export function signal<T>(v: T): (() => T) & { set(next: T): void };
  export function viewChild<T>(locator: string): () => T | undefined;
  export namespace viewChild { export function required<T>(locator: string): () => T; }
}
`,
          };

          const extraPaths = {};
          const siteRegistryDir = resolve(ENGINE_ROOT, '..', 'site', 'public', 'r');
          const shadcnSnippets = [];
          const reactSnippets = [];
          const vueScripts = [];
          const svelteScripts = [];
          const angularClasses = [];
          const astroScripts = [];
          const solidSnippets = [];

          for (const id of requiredOptionIds) {
            const slug = mcp.MCP_SHADCN_REGISTRY[id];

            // React
            const reactRes = mcp.generateComponentCode({ component: id, framework: 'react' });
            reactSnippets.push({ name: `react-${id}.tsx`, code: extractFence(reactRes.text, 'tsx') });

            // Vue (<script setup lang="ts">)
            const vueRes = mcp.generateComponentCode({ component: id, framework: 'vue' });
            const vueCode = extractFence(vueRes.text, 'vue');
            const vueScriptMatch = /<script setup lang="ts">\n([\s\S]*?)\n<\/script>/.exec(vueCode);
            assert(vueScriptMatch, `Vue codegen for ${id} missing <script setup lang="ts">`);
            vueScripts.push({ name: `vue-${id}.ts`, code: vueScriptMatch[1] });

            // Svelte (<script lang="ts"> + inline use:asciify={{ ... }} action call)
            const svelteRes = mcp.generateComponentCode({ component: id, framework: 'svelte' });
            const svelteCode = extractFence(svelteRes.text, 'svelte');
            const svelteScriptMatch = /<script lang="ts">\n([\s\S]*?)\n<\/script>/.exec(svelteCode);
            assert(svelteScriptMatch, `Svelte codegen for ${id} missing <script lang="ts">`);
            if (id !== 'ascii-disintegrate') {
              const useMatch = /use:asciify=\{\{([\s\S]*?)\}\}/.exec(svelteCode);
              assert(useMatch, `Svelte codegen for ${id} missing use:asciify={{ ... }}`);
              svelteScripts.push({
                name: `svelte-${id}.ts`,
                code: `${svelteScriptMatch[1]}\nexport function mountCheck(node: HTMLElement) { return asciify(node, {${useMatch[1]}}); }\n`,
              });
            }

            // Angular
            const ngRes = mcp.generateComponentCode({ component: id, framework: 'angular' });
            angularClasses.push({ name: `angular-${id}.ts`, code: extractFence(ngRes.text, 'ts') });

            // Astro (<script>)
            const astroRes = mcp.generateComponentCode({ component: id, framework: 'astro' });
            const astroCode = extractFence(astroRes.text, 'astro');
            const astroScriptMatch = /<script>\n([\s\S]*?)\n<\/script>/.exec(astroCode);
            assert(astroScriptMatch, `Astro codegen for ${id} missing <script>`);
            astroScripts.push({ name: `astro-${id}.ts`, code: astroScriptMatch[1] });

            // Solid (non-JSX primitive check for createAsciify)
            const solidRes = mcp.generateComponentCode({ component: id, framework: 'solid' });
            const solidCode = extractFence(solidRes.text, 'tsx');
            if (id !== 'ascii-disintegrate') {
              const callMatch = solidCode.match(/(import[\s\S]*?)\n\nexport function[\s\S]*?(const \{ ref \} = createAsciify\([\s\S]*?\);)/);
              assert(callMatch, `Solid codegen for ${id} missing createAsciify`);
              solidSnippets.push({
                name: `solid-${id}.ts`,
                code: `${callMatch[1]}\nexport function solidCheck() {\n  ${callMatch[2]}\n  return ref;\n}\n`,
              });
            }

            // shadcn: compile against the real built `site/public/r/<slug>.json` component file when present!
            const regFile = join(siteRegistryDir, `${slug}.json`);
            if (existsSync(regFile)) {
              const regJson = JSON.parse(await readFile(regFile, 'utf8'));
              const targetRel = `shadcn/${slug}.tsx`;
              extraFiles[targetRel] = regJson.files[0].content;
              extraPaths[`@/components/asciify/${slug}`] = [`./${targetRel}`];
              const shadcnRes = mcp.generateComponentCode({ component: id, framework: 'shadcn' });
              shadcnSnippets.push({ name: `shadcn-usage-${id}.tsx`, code: extractFence(shadcnRes.text, 'tsx') });
            }
          }

          for (const item of [...reactSnippets, ...vueScripts, ...svelteScripts, ...angularClasses, ...astroScripts, ...solidSnippets, ...shadcnSnippets]) {
            extraFiles[item.name] = item.code;
          }

          await compileStrictTs(
            tmpRoot,
            'task13-codegen',
            'index.ts',
            'export const ok = true;\n',
            extraFiles,
            { experimentalDecorators: true, paths: extraPaths },
          );

          return `25×7 zero as-never, ${requiredOptionIds.length} comps × 7 frameworks (incl. ${shadcnSnippets.length} real shadcn) tsc --strict PASS`;
        },
      },
    ];

    const results = [];
    for (const task of tasks) {
      const t0 = performance.now();
      try {
        const detail = await task.run();
        results.push({ id: task.id, name: task.name, status: 'PASS', ms: Math.round(performance.now() - t0), detail });
      } catch (err) {
        results.push({
          id: task.id,
          name: task.name,
          status: 'FAIL',
          ms: Math.round(performance.now() - t0),
          detail: (err instanceof Error ? err.message : String(err)).replace(/\s+/g, ' ').slice(0, 220),
        });
      }
    }

    const totalMs = Math.round(performance.now() - startedAll);
    const passed = results.filter(r => r.status === 'PASS').length;

    const idW = 2;
    const statusW = 4;
    const msW = 7;
    const nameW = Math.max(24, ...results.map(r => r.name.length));
    const hr = `${'-'.repeat(idW + 2)}+${'-'.repeat(nameW + 2)}+${'-'.repeat(statusW + 2)}+${'-'.repeat(msW + 2)}+${'-'.repeat(42)}`;

    console.log('');
    console.log('asciify-engine v5.7.0 — Blind 13-Task AI Agent Eval');
    console.log(hr);
    console.log(
      ` ${'#'.padStart(idW)} | ${'Task'.padEnd(nameW)} | ${'Stat'.padEnd(statusW)} | ${'Time'.padStart(msW)} | Detail`,
    );
    console.log(hr);
    for (const r of results) {
      console.log(
        ` ${String(r.id).padStart(idW)} | ${r.name.padEnd(nameW)} | ${r.status.padEnd(statusW)} | ${`${r.ms}ms`.padStart(msW)} | ${r.detail}`,
      );
    }
    console.log(hr);
    console.log(`Result: ${passed}/${results.length} PASS (${totalMs}ms)`);
    console.log('');

    process.exitCode = passed === results.length ? 0 : 1;
  } finally {
    await rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
  }
}

await main();
