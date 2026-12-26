import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { resolve } from 'node:path';
import { build as esbuild } from 'esbuild';
import { build, defineConfig, type Options } from 'tsup';

// The kit draws with the field; it imports the published `./field` build rather than bundling a second copy of it. Its
// imports of the field's shared context and frame loop (`../field/field-gl`, `../field/glyph-field`) go there too: a second
// copy would be a second context, frame loop and memory budget, blind to the fields the first one draws.
const sharedField = (file: (format: string) => string) => ({
  name: 'kit-shared-field',
  setup(build: { initialOptions: { outExtension?: Record<string, string> }; onResolve(options: { filter: RegExp }, callback: () => { path: string; external: boolean }): void }) {
    // tsup builds CJS through an ESM pass when tree shaking, so the output extension is what tells the formats apart.
    const path = file(build.initialOptions.outExtension?.['.js'] === '.cjs' ? 'cjs' : 'js');
    build.onResolve({ filter: /^\.\.\/field(\/field-gl|\/glyph-field)?$/ }, () => ({ path, external: true }));
  },
});

const sharedKit = () => ({
  name: 'v5-shared-kit',
  setup(build: { initialOptions: { outExtension?: Record<string, string> }; onResolve(options: { filter: RegExp }, callback: () => { path: string; external: boolean }): void }) {
    const ext = build.initialOptions.outExtension?.['.js'] === '.cjs' ? 'cjs' : 'js';
    build.onResolve({ filter: /^\.\/kit$/ }, () => ({ path: `./kit.${ext}`, external: true }));
  },
});

// `import source from './x?worker-source'` inlines x, bundled and minified, as a script string: the Studio starts its
// render worker from a Blob URL, so hosts need no worker file, bundler plugin or extra request.
const workerSource = {
  name: 'worker-source',
  setup(build: { onResolve(options: { filter: RegExp }, callback: (args: { path: string; resolveDir: string }) => { path: string; namespace: string }): void; onLoad(options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => Promise<{ contents: string; loader: 'js' }>): void }) {
    build.onResolve({ filter: /\?worker-source$/ }, args => ({ path: resolve(args.resolveDir, args.path.replace(/\?worker-source$/, '.ts')), namespace: 'worker-source' }));
    build.onLoad({ filter: /.*/, namespace: 'worker-source' }, async args => {
      const result = await esbuild({ entryPoints: [args.path], bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2020', minify: true, legalComments: 'none' });
      return { contents: `export default ${JSON.stringify(result.outputFiles[0].text)};`, loader: 'js' };
    });
  },
};

// The ESM studio fetches its worker script as a chunk of its own (dist/studio-worker.js) on the first mount, and the GPU
// text converter (dist/headless-gpu-worker.js) and a field drawn in a worker (dist/field-worker.js) theirs when they first
// start; the CJS
// build, for Node and SSR where no worker runs, keeps it inline.
const workerChunk = {
  name: 'studio-worker-chunk',
  setup(build: { initialOptions: { outExtension?: Record<string, string> }; onResolve(options: { filter: RegExp }, callback: (args: { path: string; importer?: string }) => { path: string; external: boolean } | undefined): void }) {
    if (build.initialOptions.outExtension?.['.js'] === '.cjs') return;
    build.onResolve({ filter: /^\.\/worker-source$/ }, () => ({ path: './studio-worker.js', external: true }));
    build.onResolve({ filter: /^\.\/gpu-worker-source$/ }, () => ({ path: './headless-gpu-worker.js', external: true }));
    build.onResolve({ filter: /^\.\/field-worker-source$/ }, () => ({ path: './field-worker.js', external: true }));
    // Heavy optional tables, shaders & neural weights: split into shared ESM chunks loaded on demand so importing a kit
    // component or plain background never downloads unused neural weights, blue-noise tables, luxury shaders, or photo cues.
    build.onResolve({ filter: /^\.\.\/kit\/spatial-infer$/ }, () => ({ path: './spatial-infer.js', external: true }));
    build.onResolve({ filter: /^\.\.\/studio\/blue-noise$|^\.\/blue-noise$/ }, () => ({ path: './blue-noise.js', external: true }));
    build.onResolve({ filter: /^\.\/field-surface-shaders$/ }, () => ({ path: './field-surface-shaders.js', external: true }));
    build.onResolve({ filter: /^\.\/look-effects$/ }, () => ({ path: './look-effects.js', external: true }));
    build.onResolve({ filter: /^\.\.\/surface\/photo-cues$/ }, () => ({ path: './photo-cues.js', external: true }));
  },
};

// The engine has no runtime dependencies. The few libraries it uses for optional features (GIF decoding and encoding, MP4
// and WebM export, figlet banners) are built, unmodified, into files of their own under dist/vendor/, each loaded only when
// its feature is first used. THIRD_PARTY.md lists them with their licences.
const FIGLET_FONTS = [...new Set([
  ...readFileSync('src/studio/figlet-fonts.ts', 'utf8').matchAll(/import\(['"]figlet\/fonts\/([^'"]+)['"]\)/g),
  ...readFileSync('src/studio/text.ts', 'utf8').matchAll(/import\("figlet\/fonts\/([^"]+)"\)/g),
  ...readFileSync('src/cli/banner.ts', 'utf8').matchAll(/import\('figlet\/fonts\/([^']+)'\)/g),
].map(match => match[1]))];
const fontFile = (name: string) => `figlet-fonts/${name.replace(/\s+/g, '-')}`;
const VENDORED: Record<string, { file: string; source: string; from: string; platform?: 'node' }> = {
  gifenc: { file: 'gifenc', from: 'gifenc', source: "export { GIFEncoder, quantize, applyPalette } from 'gifenc';" },
  'gifuct-js': { file: 'gifuct-js', from: 'gifuct-js', source: "import * as gif from 'gifuct-js'; export const parseGIF = gif.parseGIF, decompressFrames = gif.decompressFrames;" },
  mediabunny: { file: 'mediabunny', from: 'mediabunny', source: "export { Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, canEncodeVideo } from 'mediabunny';" },
  'figlet/browser': { file: 'figlet', from: 'figlet', source: "export { default } from 'figlet/browser';" },
  ...Object.fromEntries(FIGLET_FONTS.map(name => [`figlet/fonts/${name}`, { file: fontFile(name), from: 'figlet', source: `export { default } from ${JSON.stringify(`figlet/fonts/${name}`)};` }])),
};
const vendored = (prefix: string) => ({
  name: 'vendored',
  setup(build: { onResolve(options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; external: boolean } | undefined): void }) {
    build.onResolve({ filter: /^(gifenc|gifuct-js|mediabunny|figlet)(\/|$)/ }, args => {
      const entry = VENDORED[args.path];
      if (!entry) throw new Error(`"${args.path}" is not vendored: add it to VENDORED in tsup.config.ts`);
      return { path: `${prefix}vendor/${entry.file}.js`, external: true };
    });
  },
});
async function buildVendor() {
  for (const entry of Object.values(VENDORED)) {
    const pkg = JSON.parse(readFileSync(`node_modules/${entry.from}/package.json`, 'utf8')) as { name: string; version: string; license: string };
    await esbuild({
      stdin: { contents: entry.source, resolveDir: process.cwd(), loader: 'js' }, outfile: `dist/vendor/${entry.file}.js`, bundle: true, format: 'esm', platform: 'browser',
      target: 'es2020', minify: true, legalComments: 'none', banner: { js: `/*! ${pkg.name} ${pkg.version} | ${pkg.license} | unmodified; see THIRD_PARTY.md */` },
    });
  }
}

const sharedReact = () => ({
  name: 'v5-shared-react',
  setup(build: { initialOptions: { outExtension?: Record<string, string> }; onResolve(options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; external: boolean }): void }) {
    const ext = build.initialOptions.outExtension?.['.js'] === '.cjs' ? 'cjs' : 'js';
    build.onResolve({ filter: /^\.\/(backgrounds|field|kit|video|headless|angular|elements)$/ }, args => ({ path: `${args.path}.${ext}`, external: true }));
  },
});

const BUILTINS = new Set(builtinModules);

const shared: Options = { sourcemap: true, splitting: false, treeshake: true, minify: 'terser', esbuildPlugins: [workerSource, vendored('./')] };

// Hosts chunk per module, so a single-module kit lands whole in every route that imports one component. Built with a
// chunk per component, a route pays for the components it imports. Each component is an entry only to mark a chunk
// boundary; its entry file holds nothing but re-exports of those chunks and is removed after the build.
const kitModules = [...new Set([...readFileSync('src/kit.ts', 'utf8').matchAll(/from '\.\/kit\/([\w/-]+)'/g)].map(match => match[1]))];
const kitEsm: Options = {
  ...shared,
  entry: { kit: 'src/kit.ts', ...Object.fromEntries(kitModules.map(name => [`kit/${name}`, `src/kit/${name}.ts`])) },
  format: ['esm'],
  splitting: true,
  // Every chunk lands in dist/kit/, one level below the field.
  esbuildPlugins: [workerSource, vendored('../'), sharedField(ext => `../field.${ext}`)],
  esbuildOptions(options) { options.chunkNames = 'kit/[name]-[hash]'; },
};

export default defineConfig([
  {
    ...shared,
    entry: ['src/index.ts', 'src/core.ts', 'src/hover.ts', 'src/studio.ts', 'src/field.ts', 'src/headless.ts', 'src/canvas.ts', 'src/glyph-net.ts', 'src/model.ts', 'src/decode.ts', 'src/diagram.ts', 'src/terminal.ts', 'src/live.ts', 'src/mcp.ts'],
    format: ['esm', 'cjs'],
    esbuildPlugins: [workerSource, workerChunk, vendored('./')],
    dts: { entry: ['src/index.ts', 'src/core.ts', 'src/hover.ts', 'src/studio.ts', 'src/field.ts', 'src/kit.ts', 'src/backgrounds.ts', 'src/components.ts', 'src/headless.ts', 'src/canvas.ts', 'src/glyph-net.ts', 'src/model.ts', 'src/decode.ts', 'src/react.ts', 'src/vue.ts', 'src/svelte.ts', 'src/solid.ts', 'src/angular.ts', 'src/astro.ts', 'src/elements.ts', 'src/elements-auto.ts', 'src/video.ts', 'src/diagram.ts', 'src/terminal.ts', 'src/live.ts', 'src/mcp.ts'] },
    clean: true,
    // After the clean build, so nothing races its clean.
    async onSuccess() {
      await Promise.all([
        buildVendor(),
        build({ ...shared, config: false, entry: { 'studio-worker': 'src/studio/worker-source.ts' }, format: ['esm'], sourcemap: false }),
        build({ ...shared, config: false, entry: { 'headless-gpu-worker': 'src/headless/gpu-worker-source.ts' }, format: ['esm'], sourcemap: false }),
        build({ ...shared, config: false, entry: { 'field-worker': 'src/field/field-worker-source.ts' }, format: ['esm'], sourcemap: false }),
        build({
          ...shared,
          config: false,
          entry: {
            'spatial-infer': 'src/kit/spatial-infer.ts',
            'blue-noise': 'src/studio/blue-noise.ts',
            'field-surface-shaders': 'src/field/field-surface-shaders.ts',
            'look-effects': 'src/field/look-effects.ts',
            'photo-cues': 'src/surface/photo-cues.ts',
          },
          format: ['esm'],
          sourcemap: true,
        }),
        build({ ...shared, config: false, entry: ['src/kit.ts'], format: ['cjs'], esbuildPlugins: [workerSource, vendored('./'), sharedField(ext => `./field.${ext}`)] }),
        build({ ...kitEsm, config: false }),
        build({ ...shared, config: false, entry: ['src/backgrounds.ts', 'src/components.ts'], format: ['esm', 'cjs'], esbuildPlugins: [workerSource, vendored('./'), sharedKit()] }),
        // Deterministic video / Remotion / Hyperframes / Motion Canvas adapter (zero React dependency).
        build({ ...shared, config: false, entry: { video: 'src/video.ts' }, format: ['esm', 'cjs'], esbuildPlugins: [sharedReact()] }),
        // React bindings: React is the one import allowed, and only here; marked for the client in frameworks that split.
        build({ ...shared, config: false, entry: { react: 'src/react.ts' }, format: ['esm', 'cjs'], external: ['react'], esbuildPlugins: [sharedReact()] }),
        // Vue 3.3+ / Nuxt 3+ bindings: `vue` is externalized and only allowed on this entry.
        build({ ...shared, config: false, entry: { vue: 'src/vue.ts' }, format: ['esm', 'cjs'], external: ['vue'], esbuildPlugins: [sharedReact()] }),
        // Zero-dependency Svelte 3/4/5 & SvelteKit actions.
        build({ ...shared, config: false, entry: { svelte: 'src/svelte.ts' }, format: ['esm', 'cjs'], esbuildPlugins: [sharedReact()] }),
        // SolidJS & SolidStart reactive primitives, directives, and components: `solid-js` is externalized and only allowed on this entry.
        build({ ...shared, config: false, entry: { solid: 'src/solid.ts' }, format: ['esm', 'cjs'], external: ['solid-js', 'solid-js/web'], esbuildPlugins: [sharedReact()] }),
        // Standalone zero-dependency native Web Components (`asciify-engine/elements`) & CDN auto-define entry (`asciify-engine/elements/auto`).
        build({ ...shared, config: false, entry: { elements: 'src/elements.ts' }, format: ['esm', 'cjs'], esbuildPlugins: [sharedReact()] }),
        build({ ...shared, config: false, entry: { 'elements-auto': 'src/elements-auto.ts' }, format: ['esm', 'cjs'], esbuildPlugins: [sharedReact()] }),
        // Zero-dependency Angular 16–20 controllers (and re-exported Custom Elements from ./elements).
        build({ ...shared, config: false, entry: { angular: 'src/angular.ts' }, format: ['esm', 'cjs'], esbuildPlugins: [sharedReact()] }),
        // Zero-dependency Astro 4/5/6 SSR attribute helpers & View Transitions lifecycle bindings.
        build({ ...shared, config: false, entry: { astro: 'src/astro.ts' }, format: ['esm', 'cjs'], esbuildPlugins: [sharedReact()] }),
        // The command line, for Node 18 and later: `npx asciify-engine photo.jpg`.
        build({ ...shared, config: false, entry: { cli: 'src/cli.ts' }, format: ['esm'], platform: 'node', target: 'node18', sourcemap: false, banner: { js: '#!/usr/bin/env node' } }),
      ]);
      // Minifying drops module directives, so the client marker goes on after.
      for (const file of ['dist/react.js', 'dist/react.cjs']) {
        const code = readFileSync(file, 'utf8');
        if (!code.startsWith('"use client"')) writeFileSync(file, `"use client";${code}`);
      }
      // `mountBackground` loads a preset by id with a dynamic import of its entry, so those stubs stay; the rest go.
      const chunks = readdirSync('dist/kit').filter(name => name.endsWith('.js')).map(name => readFileSync(`dist/kit/${name}`, 'utf8')).join('\n');
      const loaded = new Set([...chunks.matchAll(/import\("\.\/([\w/-]+)\.js"\)/g)].map(match => match[1]));
      for (const name of kitModules) {
        const stub = readFileSync(`dist/kit/${name}.js`, 'utf8').replace(/\/\/# sourceMappingURL=\S+\s*$/, '');
        if (!/^(export\{[^}]*\}from"[^"]+";|import"[^"]+";)*$/.test(stub)) throw new Error(`dist/kit/${name}.js holds code of its own`);
        rmSync(`dist/kit/${name}.js.map`, { force: true });
        if (loaded.has(name)) writeFileSync(`dist/kit/${name}.js`, stub);
        else rmSync(`dist/kit/${name}.js`, { force: true });
      }
      for (const name of loaded) if (!kitModules.includes(name)) throw new Error(`dist/kit loads ./${name}.js, which is not a kit module`);
      // No runtime dependencies: nothing built may import a package by name (Node built-ins aside).
      const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(item => item.isDirectory() ? walk(`${dir}/${item.name}`) : /\.(js|cjs|d\.ts|d\.cts)$/.test(item.name) ? [`${dir}/${item.name}`] : []);
      for (const file of walk('dist')) {
        // Declarations: doc comments show examples that import other packages; only the code lines count.
        const code = /\.d\.c?ts$/.test(file) ? readFileSync(file, 'utf8').split('\n').filter(line => !/^\s*(\*|\/\*|\/\/)/.test(line)).join('\n') : readFileSync(file, 'utf8');
        for (const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"'./][^"']*)["']/g)) {
          const name = match[1];
          if (name.startsWith('node:') || (file === 'dist/cli.js' && BUILTINS.has(name))) continue;
          if (name === 'react' && /^dist\/react\.(js|cjs|d\.ts|d\.cts)$/.test(file)) continue;
          if (name === 'vue' && /^dist\/vue\.(js|cjs|d\.ts|d\.cts)$/.test(file)) continue;
          if ((name === 'solid-js' || name === 'solid-js/web') && /^dist\/solid\.(js|cjs|d\.ts|d\.cts)$/.test(file)) continue;
          if (file.startsWith('dist/vendor/') || /worker\.js$/.test(file)) continue;
          throw new Error(`${file} imports "${name}": the engine ships with no dependencies`);
        }
      }
      // One shared context per page: the kit, video, elements, and framework adapters must reach the field's through ./field, never carry a copy of their own.
      for (const file of ['dist/kit.cjs', 'dist/video.js', 'dist/video.cjs', 'dist/react.js', 'dist/react.cjs', 'dist/vue.js', 'dist/vue.cjs', 'dist/svelte.js', 'dist/svelte.cjs', 'dist/solid.js', 'dist/solid.cjs', 'dist/elements.js', 'dist/elements.cjs', 'dist/elements-auto.js', 'dist/elements-auto.cjs', 'dist/angular.js', 'dist/angular.cjs', 'dist/astro.js', 'dist/astro.cjs', ...readdirSync('dist/kit').filter(name => name.endsWith('.js')).map(name => `dist/kit/${name}`)]) {
        if (readFileSync(file, 'utf8').includes('Glyph field program failed to link')) throw new Error(`${file} bundles its own copy of the field's shared context`);
      }
      // Headless entry point must never bundle the WebGL2 GlyphField / DOM runtime.
      for (const file of ['dist/headless.js', 'dist/headless.cjs']) {
        if (readFileSync(file, 'utf8').includes('Glyph field program failed to link')) throw new Error(`${file} leaks the WebGL2 GlyphField runtime`);
      }
    },
  },
]);
