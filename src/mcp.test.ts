import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CORE_MCP_TOOLS,
  createMcpHandler,
  findRecipe,
  generateBackgroundCode,
  generateComponentCode,
  MCP_BACKGROUND_FRAMEWORKS,
  MCP_BACKGROUNDS,
  MCP_CLICKS,
  MCP_COMPONENT_FRAMEWORKS,
  MCP_COMPONENTS,
  MCP_CURSORS,
  MCP_DEFAULT_VERSION,
  MCP_DITHER_ENGINES,
  MCP_ENTRY_POINTS,
  MCP_FINISHES,
  MCP_KIT_STYLES,
  MCP_MARKS,
  MCP_PROMPTS,
  MCP_RECIPES,
  MCP_SHADCN_ITEMS,
  MCP_SHADCN_REGISTRY,
  recommendAsciify,
  validateAsciify,
  type McpDocsProvider,
} from './mcp';
import { FIELD_MARKS } from './field/field-model';
import { KIT_STYLES } from './kit/core-live';
import { SHADER_PALETTES } from './kit/shader-palettes';
import { CHARACTER_SETS } from './studio/characters';
import { DITHER_ALGORITHMS, STUDIO_PALETTES } from './studio/model';
import { PALETTES } from './taxonomy';

const memoryDocs: McpDocsProvider = {
  async listTopics() {
    return ['skill', 'components', 'kit', 'glyph-field', 'headless'];
  },
  async readTopic(topic) {
    if (topic === 'skill') return '# Asciify Engine\nSee [components](references/components.md).';
    if (topic === 'components') return '# Components\nUse `streamText`, `spatialRelight`, `luxuryField`.';
    return null;
  },
};

describe('asciify-engine/mcp pure v5.7.0 core', () => {
  const handler = createMcpHandler({ version: '5.7.0', mode: 'http', docs: memoryDocs });

  it('stays 100% pure & edge-safe (zero node: imports and zero bare external import literals)', () => {
    const src = readFileSync(resolve(__dirname, 'mcp.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]node:/);
    // Matches the zero-dependency scanner in tsup.config.ts
    const bareImportMatches = [...src.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"'./][^"']*)["']/g)];
    expect(bareImportMatches.map(m => m[0])).toEqual([]);
  });

  it('eliminates every stale count and matches engine canonical sources of truth 1-to-1', async () => {
    // Dither engines match DITHER_ALGORITHMS (excluding 'none') exactly
    const canonicalDithers = DITHER_ALGORITHMS.filter(d => d !== 'none');
    expect(new Set(MCP_DITHER_ENGINES)).toEqual(new Set(canonicalDithers));
    expect(MCP_DITHER_ENGINES).toHaveLength(19);

    // Canonical counts
    expect(MCP_BACKGROUNDS).toHaveLength(25);
    expect(MCP_FINISHES).toHaveLength(11);
    expect(MCP_CURSORS).toHaveLength(12);
    expect(MCP_CLICKS).toHaveLength(8);
    expect(MCP_MARKS).toHaveLength(23);
    expect([...MCP_MARKS]).toEqual([...FIELD_MARKS]);
    expect(MCP_MARKS).toContain('braille');
    expect(MCP_MARKS).toContain('octant');
    expect(MCP_KIT_STYLES).toHaveLength(56);
    expect([...MCP_KIT_STYLES]).toEqual(Object.keys(KIT_STYLES));
    expect(MCP_COMPONENTS).toHaveLength(25);
    expect(MCP_COMPONENTS.find(c => c.id === 'ascii-hero')).toMatchObject({ exportName: 'AsciiHero', entry: 'asciify-engine/react', category: 'Shaders' });
    expect(MCP_SHADCN_ITEMS).toHaveLength(27);
    expect(MCP_SHADCN_ITEMS).toContain('ascii-hero');
    expect(MCP_SHADCN_ITEMS).toContain('asciify-background');
    expect(MCP_SHADCN_ITEMS).toContain('spatial-relight');
    expect(MCP_SHADCN_ITEMS).toContain('luxury-field');
    expect(MCP_SHADCN_ITEMS).toContain('dual-reality');
    expect(MCP_SHADCN_ITEMS).toContain('variable-copy');
    expect(MCP_SHADCN_ITEMS).toContain('morph-hero');
    expect(MCP_SHADCN_ITEMS).toContain('image-accordion');
    expect(MCP_SHADCN_ITEMS).toContain('ascii-video');
    expect(MCP_SHADCN_ITEMS).toContain('ascii-dropzone');
    expect(MCP_SHADCN_ITEMS).toContain('ascii-disintegrate');
    expect(MCP_SHADCN_ITEMS).toContain('ascii-chart');
    expect(MCP_SHADCN_ITEMS).toContain('ai-thinking');
    expect(MCP_SHADCN_REGISTRY['hero-background']).toBe('asciify-background');
    expect(MCP_SHADCN_REGISTRY['dither-glow']).toBe('dither-gradient');
    expect(MCP_SHADCN_REGISTRY['ascii-globe']).toBe('asciify-globe');
    expect(MCP_SHADCN_REGISTRY.wordmark).toBe('ascii-wordmark');
    expect(MCP_SHADCN_REGISTRY['voice-field']).toBe('voice-orb');
    expect(MCP_SHADCN_REGISTRY['image-compare']).toBe('ascii-compare');
    expect(MCP_SHADCN_REGISTRY['spatial-relight']).toBe('spatial-relight');
    expect(MCP_SHADCN_REGISTRY['luxury-field']).toBe('luxury-field');
    expect(MCP_SHADCN_REGISTRY.video).toBe('ascii-video');
    expect(MCP_SHADCN_REGISTRY.thinking).toBe('ai-thinking');
    for (const slug of Object.values(MCP_SHADCN_REGISTRY)) {
      expect((MCP_SHADCN_ITEMS as readonly string[])).toContain(slug);
    }
    for (const comp of MCP_COMPONENTS) {
      expect(MCP_SHADCN_REGISTRY[comp.id], `missing shadcn mapping for ${comp.id}`).toBeDefined();
    }
    expect(MCP_RECIPES).toHaveLength(22);
    expect(MCP_ENTRY_POINTS).toHaveLength(26);
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/vue');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/svelte');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/angular');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/astro');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/solid');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/elements');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/elements/auto');
    expect(MCP_DEFAULT_VERSION).toBe('5.7.0');
    expect(MCP_PROMPTS).toHaveLength(10);
    expect(Object.keys(CHARACTER_SETS)).toHaveLength(31);
    expect(Object.keys(SHADER_PALETTES)).toHaveLength(21);
    expect(Object.keys(STUDIO_PALETTES)).toHaveLength(29);

    // Accurate shader preset default palettes & finishes
    expect(MCP_BACKGROUNDS.find(b => b.id === 'shaderThermal')).toMatchObject({ defaultFinish: 'grain', defaultPalette: 'thermal-lime' });
    expect(MCP_BACKGROUNDS.find(b => b.id === 'shaderRibbon')).toMatchObject({ defaultFinish: 'hybrid', defaultPalette: 'wrapped-acid' });
    expect(MCP_BACKGROUNDS.find(b => b.id === 'shaderGrain')).toMatchObject({ defaultFinish: 'grain', defaultPalette: 'riso-vermilion' });
    expect(MCP_BACKGROUNDS.find(b => b.id === 'shaderTopo')).toMatchObject({ defaultFinish: 'ascii', defaultPalette: 'wrapped-solar' });
    expect(MCP_BACKGROUNDS.find(b => b.id === 'shaderZine')).toMatchObject({ defaultFinish: 'halftone', defaultPalette: 'aurora' });

    // No stale "7 finishes" or "7 Retina finishes" anywhere in background/component/tool/resource metadata
    const fluid = MCP_BACKGROUNDS.find(b => b.id === 'fluid');
    expect(fluid?.summary).toContain('11 finishes');
    expect(fluid?.summary).not.toContain('7 finishes');

    const ditherGlow = MCP_COMPONENTS.find(c => c.id === 'dither-glow');
    expect(ditherGlow?.keyOptions).toEqual(['lights', 'colors', 'base', 'motion', 'follow', 'pointer', 'layer']);

    const ditherImg = MCP_COMPONENTS.find(c => c.id === 'dither-image');
    expect(ditherImg?.keyOptions).toEqual(expect.arrayContaining(['algorithm', 'palette', 'colorSpace', 'linear', 'scale', 'amount', 'threshold', 'mark', 'tones', 'reveal']));

    // 4 new flagship components present with exact exports & categories
    expect(MCP_COMPONENTS.find(c => c.id === 'spatial-relight')).toMatchObject({ exportName: 'spatialRelight', entry: 'asciify-engine/components', category: 'Media' });
    expect(MCP_COMPONENTS.find(c => c.id === 'luxury-field')).toMatchObject({ exportName: 'luxuryField', entry: 'asciify-engine/components', category: 'Shaders' });
    expect(MCP_COMPONENTS.find(c => c.id === 'dual-reality')).toMatchObject({ exportName: 'dualRealityField', entry: 'asciify-engine/components', category: 'Reveals' });
    expect(MCP_COMPONENTS.find(c => c.id === 'variable-copy')).toMatchObject({ exportName: 'variableCopyField', entry: 'asciify-engine/components', category: 'Typography' });

    // No stale numbers in tool descriptions or initialize instructions; anti-hand-rolling creative rule leads instructions
    const init = await handler.handleRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }) as {
      result: {
        instructions: string;
        capabilities: Record<string, unknown>;
        serverInfo: { name: string; version: string; description?: string; websiteUrl?: string; icons?: { src: string; mimeType: string; sizes: string[] }[] };
      };
    };
    expect(init.result.capabilities).toHaveProperty('completions');
    expect(init.result.serverInfo).toMatchObject({
      name: 'asciify-engine',
      version: '5.7.0',
      websiteUrl: 'https://asciify.org',
    });
    expect(init.result.serverInfo.description).toBeTruthy();
    expect(init.result.serverInfo.icons?.[0]).toMatchObject({
      src: 'https://asciify.org/brand/ascii-v1/icon-192.png',
      mimeType: 'image/png',
      sizes: ['192x192'],
    });
    expect(init.result.instructions).toMatch(/^Never hand-code a raw <canvas>/);
    expect(init.result.instructions).toContain('defineBackground');
    expect(init.result.instructions).toContain('mountCellProgram');
    expect(init.result.instructions).toContain('createAsciiCanvas');
    expect(init.result.instructions).toContain('23 GPU marks');
    expect(init.result.instructions).toContain('56 kit styles');
    expect(init.result.instructions).toContain('26 published entry points');
    expect(init.result.instructions).toContain('asciify-engine/vue');
    expect(init.result.instructions).toContain('asciify-engine/svelte');
    expect(init.result.instructions).toContain('asciify-engine/angular');
    expect(init.result.instructions).toContain('asciify-engine/astro');
    expect(init.result.instructions).toContain('asciify-engine/solid');
    expect(init.result.instructions).toContain('asciify-engine/elements');
    expect(init.result.instructions).toContain('Astro');
    expect(init.result.instructions).toContain('v5.7.0');

    // No invalid object ink syntax (`ink: { light: ..., dark: ... }`) anywhere in recipes, component codegen, or recommendations.
    const wmRecipe = MCP_RECIPES.find(r => r.id === 'footer-wordmark');
    expect(wmRecipe?.code).not.toMatch(/ink:\s*\{/);
    expect(wmRecipe?.code).toContain("ink: '#141413'");
    const wmVanilla = generateComponentCode({ component: 'wordmark', framework: 'vanilla' });
    const wmReact = generateComponentCode({ component: 'wordmark', framework: 'react' });
    expect(wmVanilla.ok && wmVanilla.text).toBeTruthy();
    expect(wmReact.ok && wmReact.text).toBeTruthy();
    if (wmVanilla.ok) expect(wmVanilla.text).not.toMatch(/ink:\s*\{/);
    if (wmReact.ok) expect(wmReact.text).not.toMatch(/ink:\s*\{/);
    const wmRec = recommendAsciify({ goal: 'reactive footer wordmark logo' });
    expect(wmRec.recommendations[0].snippet).not.toMatch(/ink:\s*\{/);
    expect(init.result.instructions).toContain('27 shadcn registry items');
    expect(init.result.instructions).not.toMatch(/7 Retina|16 shader|23 character|20 flagship|12 recipes|21 marks|9 shadcn|10 shadcn|18 shadcn/);
    expect(init.result.instructions).toContain('31 canonical character sets');
    expect(init.result.instructions).toContain('25 flagship UI components');

    for (const tool of CORE_MCP_TOOLS) {
      expect(tool.description, tool.name).not.toMatch(/7 Retina|16 shader|23 character|20 components|20 flagship|12 recipes|21 marks|9 shadcn|10 shadcn|18 shadcn/);
    }

    const optsRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'asciify_options', arguments: {} },
    }) as { result: { content: { text: string }[] } };
    const optsText = optsRes.result.content[0].text;
    expect(optsText).toContain('Entry Points (26)');
    expect(optsText).toContain('asciify-engine/vue');
    expect(optsText).toContain('asciify-engine/svelte');
    expect(optsText).toContain('asciify-engine/angular');
    expect(optsText).toContain('asciify-engine/astro');
    expect(optsText).toContain('asciify-engine/solid');
    expect(optsText).toContain('asciify-engine/elements');
    expect(optsText).toContain('Backgrounds (25)');
    expect(optsText).toContain('Unified Finishes (11, all 25 backgrounds)');
    expect(optsText).toContain('Field Marks (23');
    expect(optsText).toContain('Kit Styles (56');
    expect(optsText).toContain('Flagship UI Components (25)');
    expect(optsText).toContain('shadcn Registry Items (27');
    expect(optsText).toContain('Production & Creative Recipes (22');
    expect(optsText).toContain('Built-in Prompts (10)');
    expect(optsText).toContain('Character sets (31)');
    expect(optsText).toContain('OKLab Dither Engines (19)');
    expect(optsText).toContain('mountCellProgram');
  });

  it('returns structuredContent + text on asciify_catalog, asciify_dither_svg, asciify_validate, and asciify_recommend', async () => {
    const catRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'asciify_catalog', arguments: { section: 'all' } },
    }) as { result: { content: { text: string }[]; structuredContent?: Record<string, unknown> } };
    expect(catRes.result.structuredContent).toBeDefined();
    const parsedCat = JSON.parse(catRes.result.content[0].text);
    expect(catRes.result.structuredContent).toEqual(parsedCat);
    expect(parsedCat.counts).toMatchObject({
      entryPoints: 26,
      backgrounds: 25,
      finishes: 11,
      hovers: 12,
      clicks: 8,
      marks: 23,
      kitStyles: 56,
      shaderPalettes: Object.keys(SHADER_PALETTES).length,
      unifiedPalettes: Object.keys(PALETTES).length,
      studioPalettes: Object.keys(STUDIO_PALETTES).length,
      charsets: Object.keys(CHARACTER_SETS).length,
      components: 25,
      shadcnItems: 27,
      ditherEngines: 19,
      recipes: 22,
      prompts: 10,
    });
    expect(parsedCat.entryPoints).toHaveLength(26);
    expect(parsedCat.entryPoints).toContain('asciify-engine/astro');
    expect(parsedCat.entryPoints).toContain('asciify-engine/solid');
    expect(parsedCat.entryPoints).toContain('asciify-engine/elements');
    expect(parsedCat.entryPoints).toContain('asciify-engine/elements/auto');
    expect(parsedCat.kitStyles).toHaveLength(56);
    const stylesRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 109,
      method: 'tools/call',
      params: { name: 'asciify_catalog', arguments: { section: 'styles' } },
    }) as { result: { structuredContent?: { kitStyles: string[] } } };
    expect(stylesRes.result.structuredContent?.kitStyles).toHaveLength(56);
    expect(parsedCat.creativeAuthoring).toMatchObject({
      rule: expect.stringContaining('Never hand-code a raw <canvas>'),
      hatches: expect.objectContaining({
        paint2d: expect.stringContaining('defineBackground'),
        customShader: expect.stringContaining('defineHover'),
        liveCellProgram: expect.stringContaining('mountCellProgram'),
        multiLayerEditor: expect.stringContaining('createAsciiCanvas'),
      }),
      recipes: expect.arrayContaining(['stateful-creative-paint', 'custom-hover-effect', 'live-cell-program']),
    });
    expect(parsedCat.marks).toContain('braille');
    expect(parsedCat.marks).toContain('octant');
    expect(parsedCat.shadcnItems).toContain('ascii-hero');

    // Palettes section includes SHADER_PALETTES + unified PALETTES + STUDIO_PALETTES
    const palRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'asciify_catalog', arguments: { section: 'palettes' } },
    }) as { result: { structuredContent?: Record<string, unknown> } };
    expect(palRes.result.structuredContent).toHaveProperty('palettes');
    expect(palRes.result.structuredContent).toHaveProperty('unifiedPalettes');
    expect(palRes.result.structuredContent).toHaveProperty('studioPalettes');

    const ditherRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'asciify_dither_svg', arguments: { kind: 'bayer8', ink: '#ffffff', paper: '#000000' } },
    }) as { result: { content: { text: string }[]; structuredContent?: { svg: string; dataUri: string } } };
    expect(ditherRes.result.structuredContent?.svg).toContain('<svg ');
    expect(ditherRes.result.structuredContent?.dataUri).toContain('data:image/svg+xml,');
    expect(JSON.parse(ditherRes.result.content[0].text)).toEqual(ditherRes.result.structuredContent);

    const valRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'asciify_validate', arguments: { config: { preset: 'shaderArcs', finish: 'hybrid', hover: 'liquid-glass', click: 'gold-bloom' } } },
    }) as { result: { content: { text: string }[]; structuredContent?: { valid: boolean; errors: string[] } } };
    expect(valRes.result.structuredContent?.valid).toBe(true);
    expect(valRes.result.structuredContent?.errors).toEqual([]);
    expect(JSON.parse(valRes.result.content[0].text)).toEqual(valRes.result.structuredContent);

    const recRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: { name: 'asciify_recommend', arguments: { goal: 'zero webgl dithered photo card', constraints: { zeroWebgl: true, lightMode: true } } },
    }) as { result: { content: { text: string }[]; structuredContent?: { recommendations: { rank: number; runtime: string }[] } } };
    expect(recRes.result.structuredContent?.recommendations).toHaveLength(3);
    expect(recRes.result.content[0].text).toContain('Top 3 Asciify Recommendations');
  });

  it('generates clean v5.7 background code across all 15 frameworks incl. Solid, Elements, Vue, Svelte, Angular, Astro & shadcn', () => {
    expect(MCP_BACKGROUND_FRAMEWORKS).toEqual([
      'react', 'nextjs', 'remotion', 'hyperframes', 'vanilla', 'vue', 'svelte', 'angular', 'astro', 'solid', 'elements', 'html', 'web-component', 'web-components', 'shadcn',
    ]);
    expect(MCP_COMPONENT_FRAMEWORKS).toEqual([
      'vanilla', 'react', 'nextjs', 'shadcn', 'vue', 'svelte', 'angular', 'astro', 'solid', 'elements', 'web-components',
    ]);

    // React uses <AsciiHero> + canonical hover/click (NOT useEffect/useRef + cursor/tap)
    const reactOut = generateBackgroundCode({
      preset: 'shaderArcs',
      finish: 'hybrid',
      palette: 'thermal-violet',
      hover: 'liquid-glass',
      click: 'gold-bloom',
      hoverOptions: { radius: 0.3, strength: 1.2 },
      clickOptions: { speed: 1.1 },
      mark: 'glyph',
      post: { bloom: 0.25, grain: 0.1 },
      depth: true,
      framework: 'react',
    });
    expect(reactOut.ok).toBe(true);
    if (reactOut.ok) {
      expect(reactOut.text).toContain("from 'asciify-engine/react'");
      expect(reactOut.text).toContain('<AsciiHero');
      expect(reactOut.text).toContain('hover="liquid-glass"');
      expect(reactOut.text).toContain('click="gold-bloom"');
      expect(reactOut.text).toContain('hoverOptions={{"radius":0.3,"strength":1.2}}');
      expect(reactOut.text).toContain('post={{"bloom":0.25,"grain":0.1}}');
      expect(reactOut.text).toContain('depth');
      expect(reactOut.text).not.toContain('useEffect');
      expect(reactOut.text).not.toContain('"cursor":');
      expect(reactOut.text).not.toContain('"tap":');
      expect(reactOut.text).toContain('"hover": "liquid-glass"');
      expect(reactOut.text).toContain('"click": "gold-bloom"');
    }

    // Next.js includes 'use client' + <AsciiBackground> when clear: false
    const nextOut = generateBackgroundCode({ preset: 'topographic', finish: 'silk', clear: false, framework: 'nextjs' });
    expect(nextOut.ok).toBe(true);
    if (nextOut.ok) {
      expect(nextOut.text).toContain("'use client';");
      expect(nextOut.text).toContain('<AsciiBackground');
    }

    // Remotion deterministic composition
    const remotionOut = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', seed: 99, framework: 'remotion' });
    expect(remotionOut.ok).toBe(true);
    if (remotionOut.ok) {
      expect(remotionOut.text).toContain('useCurrentFrame');
      expect(remotionOut.text).toContain('useVideoConfig');
      expect(remotionOut.text).toContain('enableVideoRenderMode()');
      expect(remotionOut.text).toContain('preloadBackground("shaderArcs")');
      expect(remotionOut.text).toContain('delayRender');
      expect(remotionOut.text).toContain('frame={frame}');
      expect(remotionOut.text).toContain('fps={fps}');
      expect(remotionOut.text).toContain('seed={99}');
      expect(remotionOut.text).toContain('allowSoftware');
      expect(remotionOut.text).toContain('preserveDrawingBuffer');
    }

    // Hyperframes pipeline
    const hyperOut = generateBackgroundCode({ preset: 'shaderRibbon', finish: 'grain', fps: 60, frame: 12, framework: 'hyperframes' });
    expect(hyperOut.ok).toBe(true);
    if (hyperOut.ok) {
      expect(hyperOut.text).toContain('createVideoBackground');
      expect(hyperOut.text).toContain('renderBackgroundFrame');
      expect(hyperOut.text).toContain('asciify-engine bg shaderRibbon');
    }

    // Shadcn imports directly from @/components/asciify/<slug> (never raw asciify-engine/react)
    const shadcnOut = generateBackgroundCode({ preset: 'halo', finish: 'foil', framework: 'shadcn' });
    expect(shadcnOut.ok).toBe(true);
    if (shadcnOut.ok) {
      expect(shadcnOut.text).toContain('npx shadcn@latest add https://asciify.org/r/asciify-background.json');
      expect(shadcnOut.text).toContain('npx shadcn@latest add https://asciify.org/r/ascii-hero.json');
      expect(shadcnOut.text).toContain('@asciify/ascii-hero');
      expect(shadcnOut.text).toContain("from '@/components/asciify/ascii-hero'");
      expect(shadcnOut.text).not.toContain("from 'asciify-engine/react'");
      expect(shadcnOut.text).not.toContain('hero-background.json');
      expect(shadcnOut.text).toContain('<AsciiHero');
    }
    const shadcnBgOnly = generateBackgroundCode({ preset: 'halo', finish: 'foil', clear: false, framework: 'shadcn' });
    expect(shadcnBgOnly.ok).toBe(true);
    if (shadcnBgOnly.ok) {
      expect(shadcnBgOnly.text).toContain("from '@/components/asciify/asciify-background'");
      expect(shadcnBgOnly.text).toContain('<AsciifyBackground');
    }

    // SolidJS, Elements, Vue, Svelte, Angular, Astro, HTML, Web Components, Vanilla
    for (const fw of ['vue', 'svelte', 'angular', 'astro', 'solid', 'elements', 'html', 'web-component', 'web-components', 'vanilla'] as const) {
      const out = generateBackgroundCode({ preset: 'fluid', finish: 'mercury', frame: 5, fps: 30, time: 0.5, seed: 7, framework: fw });
      expect(out.ok, fw).toBe(true);
      if (out.ok) {
        expect(out.text, fw).toContain('fluid');
        expect(out.text, fw).toContain('mercury');
      }
    }

    // Native v5.7 SolidJS (<AsciiHero> / <AsciiBackground> from asciify-engine/solid)
    const solidHero = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'solid' });
    expect(solidHero.ok).toBe(true);
    if (solidHero.ok) {
      expect(solidHero.text).toContain("from 'asciify-engine/solid'");
      expect(solidHero.text).toContain('<AsciiHero');
    }
    const solidBg = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', clear: false, framework: 'solid' });
    expect(solidBg.ok).toBe(true);
    if (solidBg.ok) {
      expect(solidBg.text).toContain("from 'asciify-engine/solid'");
      expect(solidBg.text).toContain('<AsciiBackground');
    }

    // Native v5.5 Vue (<AsciiHero> / <AsciiBackground> from asciify-engine/vue)
    const vueHero = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'vue' });
    expect(vueHero.ok).toBe(true);
    if (vueHero.ok) {
      expect(vueHero.text).toContain('<script setup lang="ts">');
      expect(vueHero.text).toContain("from 'asciify-engine/vue'");
      expect(vueHero.text).toContain('<AsciiHero');
    }
    const vueBg = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', clear: false, framework: 'vue' });
    expect(vueBg.ok).toBe(true);
    if (vueBg.ok) {
      expect(vueBg.text).toContain('<AsciiBackground');
    }

    // Native v5.5 Svelte (use:asciiBackground from asciify-engine/svelte)
    const svelteOut = generateBackgroundCode({ preset: 'shaderPrism', finish: 'grain', framework: 'svelte' });
    expect(svelteOut.ok).toBe(true);
    if (svelteOut.ok) {
      expect(svelteOut.text).toContain('<script lang="ts">');
      expect(svelteOut.text).toContain("from 'asciify-engine/svelte'");
      expect(svelteOut.text).toContain('use:asciiBackground={{');
    }

    // Native v5.5 Angular 19 standalone component (createAsciiBackgroundController with NgZone + DestroyRef)
    const ngOut = generateBackgroundCode({ preset: 'halo', finish: 'silk', framework: 'angular' });
    expect(ngOut.ok).toBe(true);
    if (ngOut.ok) {
      expect(ngOut.text).toContain("from '@angular/core'");
      expect(ngOut.text).toContain("from 'asciify-engine/angular'");
      expect(ngOut.text).toContain('createAsciiBackgroundController');
      expect(ngOut.text).toContain('NgZone');
      expect(ngOut.text).toContain('DestroyRef');
      expect(ngOut.text).toContain('standalone: true');
    }

    // Native v5.6 Astro (.astro frontmatter astroHeroAttrs / astroBackgroundAttrs + initAsciifyAstro View Transitions)
    const astroHero = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', hover: 'fluid', framework: 'astro' });
    expect(astroHero.ok).toBe(true);
    if (astroHero.ok) {
      expect(astroHero.text).toContain("from 'asciify-engine/astro'");
      expect(astroHero.text).toContain('astroHeroAttrs');
      expect(astroHero.text).toContain('initAsciifyAstro()');
      expect(astroHero.text).toContain('registerAsciifyElements');
      expect(astroHero.text).toContain('astro:before-swap');
    }
    const astroBg = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', clear: false, framework: 'astro' });
    expect(astroBg.ok).toBe(true);
    if (astroBg.ok) {
      expect(astroBg.text).toContain("from 'asciify-engine/astro'");
      expect(astroBg.text).toContain('astroBackgroundAttrs');
      expect(astroBg.text).toContain('initAsciifyAstro()');
    }

    // Native v5.7 Standalone Web Components (asciify-engine/elements + CDN /elements/auto)
    const wcOut = generateBackgroundCode({ preset: 'halo', finish: 'hybrid', framework: 'web-components' });
    expect(wcOut.ok).toBe(true);
    if (wcOut.ok) {
      expect(wcOut.text).toContain("from 'asciify-engine/elements'");
      expect(wcOut.text).toContain('https://esm.sh/asciify-engine/elements/auto');
      expect(wcOut.text).toContain('registerAsciifyElements()');
      expect(wcOut.text).toContain('<ascii-background preset="halo" finish="hybrid"');
    }
  });

  it('validates configs and audits code for deprecated presets/hovers, removed APIs, and Remotion bugs', () => {
    // Valid full config including true 2x4 GPU marks ('braille', 'octant')
    const good = validateAsciify({
      config: {
        preset: 'shaderArcs',
        finish: 'mercury',
        hover: 'silk-fold',
        click: 'gold-bloom',
        palette: 'nord', // unified PALETTES name
        charset: 'photo', // new canonical charset
        ditherAlgorithm: 'riemersma',
        mark: 'octant',
      },
    });
    expect(good.valid).toBe(true);
    expect(good.errors).toEqual([]);

    expect(validateAsciify({ config: { preset: 'halo', mark: 'braille' } }).valid).toBe(true);
    const octantBg = generateBackgroundCode({ preset: 'shaderArcs', mark: 'octant', finish: 'hybrid', framework: 'react' });
    expect(octantBg.ok).toBe(true);
    if (octantBg.ok) expect(octantBg.text).toContain('mark="octant"');

    // Deprecated presets & hover
    const dep = validateAsciify({
      config: { preset: 'aurora', hover: 'rake', click: 'none', palette: ['#000', '#fff'], charset: ' .:-=+*#%@' },
    });
    expect(dep.valid).toBe(true);
    expect(dep.warnings.some(w => w.includes('aurora'))).toBe(true);
    expect(dep.warnings.some(w => w.includes('rake'))).toBe(true);
    expect(dep.suggestions.some(s => s.includes('mesh'))).toBe(true);
    expect(dep.suggestions.some(s => s.includes('silk-fold'))).toBe(true);

    // Invalid config entries
    const bad = validateAsciify({
      config: {
        preset: 'doesNotExist',
        finish: 'glossy',
        hover: 'teleport',
        click: 'explode',
        palette: 'not-a-palette',
        ditherAlgorithm: 'sierra-two-row',
      },
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(6);
    expect(bad.suggestions.some(s => s.includes('sierra'))).toBe(true);

    // Removed APIs in code
    const removed = validateAsciify({
      code: `import { ART_STYLE_PRESETS, CHARSET_SEQUENCES, LIVING_STYLE_PRESETS } from 'asciify-engine';\nbackground(el, voidWell, { hover: 'rake' });`,
    });
    expect(removed.valid).toBe(false);
    expect(removed.errors.some(e => e.includes('ART_STYLE_PRESETS'))).toBe(true);
    expect(removed.errors.some(e => e.includes('CHARSET_SEQUENCES'))).toBe(true);
    expect(removed.errors.some(e => e.includes('LIVING_STYLE_PRESETS'))).toBe(true);
    expect(removed.warnings.some(w => w.includes('voidWell'))).toBe(true);
    expect(removed.warnings.some(w => w.includes('rake'))).toBe(true);

    // Non-deterministic Remotion code flagged
    const badRemotion = validateAsciify({
      code: `import { AbsoluteFill } from 'remotion';\nimport { AsciiBackground } from 'asciify-engine/react';\nexport const Scene = () => <AbsoluteFill><AsciiBackground preset="shaderArcs" /></AbsoluteFill>;`,
    });
    expect(badRemotion.valid).toBe(false);
    expect(badRemotion.errors.some(e => e.includes('frame'))).toBe(true);
    expect(badRemotion.warnings.some(w => w.includes('allowSoftware'))).toBe(true);

    // Valid palette="aurora" does NOT false-positive as deprecated preset "aurora"
    const auroraPalette = validateAsciify({
      code: `import { AsciiHero } from 'asciify-engine/react';\nexport const Hero = () => <AsciiHero preset="shaderArcs" palette="aurora" finish="hybrid" />;`,
    });
    expect(auroraPalette.valid).toBe(true);
    expect(auroraPalette.warnings).toEqual([]);

    // Deterministic Remotion code passes cleanly
    const goodRemotion = validateAsciify({
      code: `import { useCurrentFrame, useVideoConfig } from 'remotion';\nimport { AsciiBackground, preloadBackground } from 'asciify-engine/react';\nimport { enableVideoRenderMode } from 'asciify-engine/video';\nenableVideoRenderMode();\nexport const Scene = () => { const frame = useCurrentFrame(); const { fps } = useVideoConfig(); return <AsciiBackground preset="shaderArcs" frame={frame} fps={fps} allowSoftware />; };`,
    });
    expect(goodRemotion.valid).toBe(true);
    expect(goodRemotion.errors).toEqual([]);
    expect(goodRemotion.warnings).toEqual([]);

    // Static checks catch common API signature mistakes
    const badTint = validateAsciify({
      code: `const h = defineHover({ name: 'v', mode: 'vortex', tint: '#38bdf8' });`,
    });
    expect(badTint.valid).toBe(false);
    expect(badTint.errors.some(e => e.includes('defineHover'))).toBe(true);

    const badClickTint = validateAsciify({
      code: `const c = defineClick({ name: 'p', mode: 'prism', tint: '#f472b6' });`,
    });
    expect(badClickTint.valid).toBe(false);
    expect(badClickTint.errors.some(e => e.includes('defineClick'))).toBe(true);

    const goodTint = validateAsciify({
      code: `const h = defineHover({ name: 'v', mode: 'vortex', color: '#38bdf8', tint: 0.55 });`,
    });
    expect(goodTint.valid).toBe(true);

    const badDrawRect = validateAsciify({
      code: `canvas.drawRect(2, 1, 24, 7, { style: 'rounded', fg: '#38bdf8' });`,
    });
    expect(badDrawRect.valid).toBe(false);
    expect(badDrawRect.errors.some(e => e.includes('drawRect'))).toBe(true);

    const goodDrawRect = validateAsciify({
      code: `canvas.drawRect(2, 1, 24, 7, { border: 'rounded', fg: '#38bdf8' });`,
    });
    expect(goodDrawRect.valid).toBe(true);

    const badAddLayer = validateAsciify({
      code: `canvas.addLayer('highlights', { opacity: 0.9 });`,
    });
    expect(badAddLayer.valid).toBe(false);
    expect(badAddLayer.errors.some(e => e.includes('addLayer'))).toBe(true);

    const goodAddLayer = validateAsciify({
      code: `canvas.addLayer({ name: 'highlights', opacity: 0.9 });`,
    });
    expect(goodAddLayer.valid).toBe(true);

    const badEncodePng = validateAsciify({
      code: `const bytes = encodePng(rasterizeGrid(grid, { scale: 2 }));`,
    });
    expect(badEncodePng.valid).toBe(false);
    expect(badEncodePng.errors.some(e => e.includes('encodePng'))).toBe(true);

    const goodEncodePng = validateAsciify({
      code: `const bytes = encodePng([rasterizeGrid(grid, { scale: 2 })], [0], false);`,
    });
    expect(goodEncodePng.valid).toBe(true);
  });

  it('rejects null and non-object JSON-RPC payloads with -32600 Invalid Request instead of crashing', async () => {
    for (const invalid of [null, undefined, 42, 'hello', true, []]) {
      const res = await handler.handleRequest(invalid) as { jsonrpc: string; id: null; error: { code: number; message: string } };
      expect(res).toEqual({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' },
      });
    }
  });

  it('generates verified strictly-typed code for all 25 components across all frameworks with zero `as never` and real shadcn imports', () => {
    for (const comp of MCP_COMPONENTS) {
      const slug = MCP_SHADCN_REGISTRY[comp.id];
      expect(slug, `missing shadcn slug for ${comp.id}`).toBeTruthy();
      for (const fw of ['react', 'nextjs', 'vanilla', 'shadcn', 'vue', 'svelte', 'angular', 'astro', 'solid', 'elements', 'web-components'] as const) {
        const res = generateComponentCode({ component: comp.id, framework: fw });
        expect(res.ok, `${comp.id} (${fw})`).toBe(true);
        if (res.ok) {
          expect(res.text).toContain(comp.id);
          expect(res.text, `${comp.id} (${fw}) has forbidden as never`).not.toContain('as never');
          expect(res.text, `${comp.id} (${fw}) has empty options stub`).not.toMatch(/options:\s*\{\s*\}/);
          if (fw === 'nextjs') expect(res.text).toContain("'use client';");
          if (fw === 'shadcn') {
            expect(res.text).toContain(`npx shadcn@latest add https://asciify.org/r/${slug}.json`);
            expect(res.text).toContain(`npx shadcn@latest add @asciify/${slug}`);
            expect(res.text).toContain(`from '@/components/asciify/${slug}'`);
            expect(res.text).not.toContain("from 'asciify-engine/react'");
            expect(res.text).not.toContain('useAsciify(');
          }
          if (fw === 'vue') expect(res.text).toContain('<script setup lang="ts">');
          if (fw === 'svelte') expect(res.text).toContain('<script lang="ts">');
          if (fw === 'angular') {
            if (comp.id !== 'ascii-disintegrate') expect(res.text).toContain("from 'asciify-engine/angular'");
            else expect(res.text).toContain('disintegrate');
          }
          if (fw === 'astro') {
            expect(res.text).toContain("from 'asciify-engine/astro'");
            if (comp.id !== 'ascii-hero' && comp.id !== 'hero-background') {
              expect(res.text).toContain('onAstroPageLoad');
              if (comp.id !== 'ascii-disintegrate') expect(res.text).toContain('mountAsciifyAstro');
            }
          }
          if (fw === 'solid') {
            if (comp.id === 'ascii-hero' || comp.id === 'hero-background') expect(res.text).toContain("from 'asciify-engine/solid'");
            else if (comp.id === 'ascii-disintegrate') expect(res.text).toContain('disintegrate');
            else expect(res.text).toContain('createAsciify');
          }
          if (fw === 'web-components' || fw === 'elements') {
            expect(res.text).toContain('registerAsciifyElements');
            expect(res.text).toContain('asciify-engine/elements');
          }
          if ((fw === 'react' || fw === 'nextjs' || fw === 'vanilla' || fw === 'shadcn') && slug) {
            expect(res.text).toContain(`npx shadcn@latest add https://asciify.org/r/${slug}.json`);
          }
        }
      }
    }

    // Lookup by exportName & ascii-hero alias
    const byExport = generateComponentCode({ component: 'spatialRelight', framework: 'react' });
    expect(byExport.ok).toBe(true);
    if (byExport.ok) expect(byExport.text).toContain('spatialRelight');

    const heroAlias = generateComponentCode({ component: 'ascii-hero', framework: 'shadcn' });
    expect(heroAlias.ok).toBe(true);
    if (heroAlias.ok) {
      expect(heroAlias.text).toContain('npx shadcn@latest add https://asciify.org/r/ascii-hero.json');
      expect(heroAlias.text).toContain("from '@/components/asciify/ascii-hero'");
      expect(heroAlias.text).toContain('<AsciiHero');
    }

    const unknown = generateComponentCode({ component: 'nonexistent-widget' });
    expect(unknown.ok).toBe(false);
  });

  it('returns deterministic top-3 recommendations tailored to constraints', () => {
    const remotionRec = recommendAsciify({ goal: '60fps deterministic ascii background video', constraints: { video: true, framework: 'remotion' } });
    expect(remotionRec.recommendations).toHaveLength(3);
    expect(remotionRec.recommendations[0].id).toBe('remotion-video-background');
    expect(remotionRec.recommendations[0].nextToolCall.tool).toBe('asciify_background_code');

    const nodeRec = recommendAsciify({ goal: 'render frames to ffmpeg on server', constraints: { nodeOnly: true, video: true } });
    expect(nodeRec.recommendations[0].id).toBe('pure-node-video-pipeline');
    for (const r of nodeRec.recommendations) {
      expect(['node-and-edge', 'zero-webgl']).toContain(r.runtime);
    }

    const zeroGlPhoto = recommendAsciify({ goal: 'dither a portrait photo with atkinson', constraints: { zeroWebgl: true, lightMode: true } });
    expect(zeroGlPhoto.recommendations[0].id).toBe('zero-webgl-oklab-dither-image');
    expect(zeroGlPhoto.recommendations[0].why).toContain('editorial-ink');
    for (const r of zeroGlPhoto.recommendations) {
      expect(['zero-webgl', 'node-and-edge']).toContain(r.runtime);
    }
  });

  it('exposes resources/templates/list and resolves asciify://recipe/{id} and asciify://preset/{id}', async () => {
    const tmplRes = await handler.handleRequest({ jsonrpc: '2.0', id: 20, method: 'resources/templates/list' }) as {
      result: { resourceTemplates: { uriTemplate: string }[] };
    };
    const templates = tmplRes.result.resourceTemplates.map(t => t.uriTemplate);
    expect(templates).toEqual(['asciify://docs/{topic}', 'asciify://recipe/{id}', 'asciify://preset/{id}']);

    const recipeRead = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 21,
      method: 'resources/read',
      params: { uri: 'asciify://recipe/remotion-video' },
    }) as { result: { contents: { mimeType: string; text: string }[] } };
    expect(recipeRead.result.contents[0].mimeType).toBe('text/markdown');
    expect(recipeRead.result.contents[0].text).toContain('enableVideoRenderMode');

    const presetRead = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 22,
      method: 'resources/read',
      params: { uri: 'asciify://preset/shaderArcs' },
    }) as { result: { contents: { mimeType: string; text: string }[] } };
    expect(presetRead.result.contents[0].mimeType).toBe('application/json');
    const presetSpec = JSON.parse(presetRead.result.contents[0].text);
    expect(presetSpec.id).toBe('shaderArcs');
    expect(presetSpec.supportedFinishes).toHaveLength(11);
    expect(presetSpec.starterConfig.hover).toBe('ripple');
    expect(presetSpec.shadcn).toBe('npx shadcn@latest add https://asciify.org/r/asciify-background.json');
    expect(presetSpec.shadcnHero).toBe('npx shadcn@latest add https://asciify.org/r/ascii-hero.json');

    // Unknown recipe/preset returns JSON-RPC error -32002
    const missing = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 23,
      method: 'resources/read',
      params: { uri: 'asciify://preset/notReal' },
    }) as { error: { code: number } };
    expect(missing.error.code).toBe(-32002);
  });

  it('includes the 3 new video/3D recipes and 2 new prompts', async () => {
    expect(findRecipe('remotion-video')?.code).toContain('enableVideoRenderMode');
    expect(findRecipe('hyperframes-ffmpeg-pipeline')?.code).toContain('renderBackgroundFrame');
    expect(findRecipe('threejs-live-field')?.code).toContain('mountGlyphField');
    expect(findRecipe(undefined, 'three.js canvas to live ascii field')?.id).toBe('threejs-live-field');

    const ditherPrompt = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 30,
      method: 'prompts/get',
      params: { name: 'add-dither-effect', arguments: { target: 'portrait', algorithm: 'riemersma' } },
    }) as { result: { messages: { content: { text: string } }[] } };
    expect(ditherPrompt.result.messages[0].content.text).toContain('riemersma');

    const remotionPrompt = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 31,
      method: 'prompts/get',
      params: { name: 'add-remotion-ascii', arguments: { preset: 'shaderPrism', finish: 'silk', fps: '60' } },
    }) as { result: { messages: { content: { text: string } }[] } };
    expect(remotionPrompt.result.messages[0].content.text).toContain('shaderPrism');
    expect(remotionPrompt.result.messages[0].content.text).toContain('enableVideoRenderMode');
  });

  it('includes live-cell-program & stateful-creative-paint recipes, build-custom-creative-ascii prompt, and creative-first recommendations', async () => {
    const liveRecipe = findRecipe('live-cell-program');
    expect(liveRecipe?.code).toContain('mountCellProgram');
    expect(liveRecipe?.code).toContain('evaluateCellFrame');
    expect(liveRecipe?.code).toContain('asciify-engine/live');
    expect(findRecipe(undefined, "Conway's Game of Life cellular automaton")?.id).toBe('live-cell-program');

    const paintRecipe = findRecipe('stateful-creative-paint');
    expect(paintRecipe?.code).toContain('defineBackground');
    expect(paintRecipe?.code).toContain('paint(ctx');
    expect(paintRecipe?.code).toContain('onHover');
    expect(paintRecipe?.code).toContain('onClick');
    expect(paintRecipe?.code).toContain("mark: 'octant'");
    expect(findRecipe(undefined, 'persistent ink trails and particle bursts on click')?.id).toBe('stateful-creative-paint');

    // Resource resolution for both new recipes
    const liveRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 40,
      method: 'resources/read',
      params: { uri: 'asciify://recipe/live-cell-program' },
    }) as { result: { contents: { text: string }[] } };
    expect(liveRes.result.contents[0].text).toContain('mountCellProgram');

    // Creative recommendation queries rank Asciify programmable hatches at #1
    const creativeCases: [string, readonly string[]][] = [
      ['custom hover effect', ['custom-hover-effect', 'stateful-creative-paint']],
      ['custom click shockwave', ['custom-hover-effect', 'stateful-creative-paint']],
      ['particle burst on click', ['stateful-creative-paint']],
      ["Conway's Game of Life", ['live-cell-program']],
      ['interactive ASCII game', ['live-cell-program']],
      ['creative coding generative art', ['custom-hover-effect', 'stateful-creative-paint', 'live-cell-program']],
      ['custom shader with braille GPU', ['custom-hover-effect', 'stateful-creative-paint']],
      ['audio visualizer per-cell spectrum', ['live-cell-program']],
      ['paint anything with octant GPU', ['stateful-creative-paint']],
    ];
    for (const [goal, expectedTop] of creativeCases) {
      const rec = recommendAsciify({ goal });
      expect(expectedTop, `goal: "${goal}" got #1=${rec.recommendations[0].id}`).toContain(rec.recommendations[0].id);
    }

    // build-custom-creative-ascii prompt resolves cleanly
    const creativePrompt = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 41,
      method: 'prompts/get',
      params: { name: 'build-custom-creative-ascii', arguments: { concept: 'falling sand with octant GPU mark', approach: 'paint', finish: 'hybrid' } },
    }) as { result: { messages: { content: { text: string } }[] } };
    const promptText = creativePrompt.result.messages[0].content.text;
    expect(promptText).toContain('Never hand-code a raw <canvas>');
    expect(promptText).toContain('stateful-creative-paint');
    expect(promptText).toContain('live-cell-program');
    expect(promptText).toContain('falling sand with octant GPU mark');
  });

  it('includes v5.5.0 vue-svelte-angular-setup & python-oklab-octants recipes and routes framework queries accurately', async () => {
    const fwRecipe = findRecipe('vue-svelte-angular-setup');
    expect(fwRecipe?.code).toContain("from 'asciify-engine/vue'");
    expect(fwRecipe?.code).toContain("from 'asciify-engine/svelte'");
    expect(fwRecipe?.code).toContain("from 'asciify-engine/angular'");
    expect(fwRecipe?.code).toContain('createAsciiBackgroundController');
    expect(fwRecipe?.code).toContain('registerAsciifyElements');

    const pyRecipe = findRecipe('python-oklab-octants');
    expect(pyRecipe?.code).toContain('to_block_grid');
    expect(pyRecipe?.code).toContain('mode="octant"');
    expect(pyRecipe?.code).toContain('dither_pixels');
    expect(pyRecipe?.code).toContain('SHADER_PALETTES');
    expect(pyRecipe?.code).toContain('create_ascii_canvas');
    expect(pyRecipe?.code).toContain('asciify-py');

    // Resource resolution for both v5.5 recipes
    const pyRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 42,
      method: 'resources/read',
      params: { uri: 'asciify://recipe/python-oklab-octants' },
    }) as { result: { contents: { text: string }[] } };
    expect(pyRes.result.contents[0].text).toContain('to_block_grid');

    // Recommend routing for Vue/Nuxt, Svelte/SvelteKit, Angular, Astro, Web Components, Python
    const vueRec = recommendAsciify({ goal: 'Nuxt 3 interactive shader hero background' });
    expect(vueRec.recommendations[0].id).toBe('vue-svelte-angular-setup');
    expect(vueRec.recommendations[0].entry).toBe('asciify-engine/vue');
    expect(vueRec.recommendations[0].nextToolCall).toEqual({ tool: 'asciify_recipe', arguments: { id: 'vue-svelte-angular-setup' } });

    const svelteRec = recommendAsciify({ goal: 'Svelte 5 SvelteKit shader background action' });
    expect(svelteRec.recommendations[0].id).toBe('vue-svelte-angular-setup');
    expect(svelteRec.recommendations[0].entry).toBe('asciify-engine/svelte');

    const ngRec = recommendAsciify({ goal: 'Angular 19 zoneless signals hero background' });
    expect(ngRec.recommendations[0].id).toBe('vue-svelte-angular-setup');
    expect(ngRec.recommendations[0].entry).toBe('asciify-engine/angular');

    const astroRec = recommendAsciify({ goal: 'Astro web components ascii hero' });
    expect(astroRec.recommendations[0].id).toBe('astro-setup');
    expect(astroRec.recommendations[0].entry).toBe('asciify-engine/astro');
    expect(astroRec.recommendations[0].nextToolCall).toEqual({ tool: 'asciify_recipe', arguments: { id: 'astro-setup' } });

    const wcRec = recommendAsciify({ goal: 'framework-agnostic custom element web component background' });
    expect(wcRec.recommendations[0].id).toBe('elements-setup');
    expect(wcRec.recommendations[0].entry).toBe('asciify-engine/elements');

    const solidRec = recommendAsciify({ goal: 'SolidJS SolidStart interactive shader hero' });
    expect(solidRec.recommendations[0].id).toBe('solid-setup');
    expect(solidRec.recommendations[0].entry).toBe('asciify-engine/solid');

    const htmxRec = recommendAsciify({ goal: 'HTMX zero-build CDN script tag background' });
    expect(htmxRec.recommendations[0].id).toBe('elements-setup');
    expect(htmxRec.recommendations[0].entry).toBe('asciify-engine/elements');

    const pyRec = recommendAsciify({ goal: 'Python Unicode 16.0 octants and OKLab dithering CLI' });
    expect(pyRec.recommendations[0].id).toBe('python-oklab-octants');
    expect(pyRec.recommendations[0].nextToolCall).toEqual({ tool: 'asciify_recipe', arguments: { id: 'python-oklab-octants' } });
  });

  it('declares outputSchema on all 4 structuredContent tools, supports completion/complete, and resolves all 10 prompts + solid-elements-setup recipe', async () => {
    const listed = await handler.handleRequest({ jsonrpc: '2.0', id: 70, method: 'tools/list' }) as {
      result: { tools: { name: string; outputSchema?: Record<string, unknown> }[] };
    };
    for (const toolName of ['asciify_catalog', 'asciify_validate', 'asciify_recommend', 'asciify_dither_svg']) {
      const def = listed.result.tools.find(t => t.name === toolName);
      expect(def?.outputSchema, `missing outputSchema on ${toolName}`).toBeDefined();
      expect(def?.outputSchema?.type).toBe('object');
    }

    // completion/complete for prompts
    const presetComp = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 71,
      method: 'completion/complete',
      params: { ref: { type: 'ref/prompt', name: 'add-shader-background' }, argument: { name: 'preset', value: 'shader' } },
    }) as { result: { completion: { values: string[]; total: number; hasMore: boolean } } };
    expect(presetComp.result.completion.values).toEqual(expect.arrayContaining(['shaderArcs', 'shaderPrism', 'shaderTopo']));
    expect(presetComp.result.completion.hasMore).toBe(false);

    const fwComp = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 72,
      method: 'completion/complete',
      params: { ref: { type: 'ref/prompt', name: 'add-framework-ascii' }, argument: { name: 'framework', value: 'sol' } },
    }) as { result: { completion: { values: string[] } } };
    expect(fwComp.result.completion.values).toContain('solid');

    const shadcnComp = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 73,
      method: 'completion/complete',
      params: { ref: { type: 'ref/prompt', name: 'add-shadcn-component' }, argument: { name: 'component', value: 'dual' } },
    }) as { result: { completion: { values: string[] } } };
    expect(shadcnComp.result.completion.values).toContain('dual-reality');

    // completion/complete for resource templates
    const docComp = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 74,
      method: 'completion/complete',
      params: { ref: { type: 'ref/resource', uri: 'asciify://docs/{topic}' }, argument: { name: 'topic', value: 'comp' } },
    }) as { result: { completion: { values: string[] } } };
    expect(docComp.result.completion.values).toContain('components');

    const recipeComp = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 75,
      method: 'completion/complete',
      params: { ref: { type: 'ref/resource', uri: 'asciify://recipe/{id}' }, argument: { name: 'id', value: 'solid' } },
    }) as { result: { completion: { values: string[] } } };
    expect(recipeComp.result.completion.values).toContain('solid-elements-setup');

    const presetUriComp = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 76,
      method: 'completion/complete',
      params: { ref: { type: 'ref/resource', uri: 'asciify://preset/{id}' }, argument: { name: 'id', value: 'ha' } },
    }) as { result: { completion: { values: string[] } } };
    expect(presetUriComp.result.completion.values).toContain('halo');

    // All 3 new prompts resolve cleanly
    for (const [name, args, expectSub] of [
      ['add-framework-ascii', { framework: 'solid', preset: 'shaderArcs' }, 'solid-elements-setup'],
      ['add-python-ascii', { task: 'octant', palette: 'sky-cobalt' }, 'python-oklab-octants'],
      ['add-shadcn-component', { component: 'dual-reality' }, '@asciify/<slug>'],
    ] as const) {
      const pRes = await handler.handleRequest({
        jsonrpc: '2.0',
        id: 77,
        method: 'prompts/get',
        params: { name, arguments: args },
      }) as { result: { messages: { content: { text: string } }[] } };
      expect(pRes.result.messages[0].content.text, name).toContain(expectSub);
    }

    // 22nd recipe solid-elements-setup + python title="ASCIIFY 5.7"
    const seRecipe = findRecipe('solid-elements-setup');
    expect(seRecipe?.code).toContain("from 'asciify-engine/solid'");
    expect(seRecipe?.code).toContain("from 'asciify-engine/elements'");
    expect(seRecipe?.code).toContain('https://esm.sh/asciify-engine/elements/auto');
    expect(findRecipe('python-oklab-octants')?.code).toContain('title="ASCIIFY 5.7"');
    expect(findRecipe('python-oklab-octants')?.code).not.toContain('ASCIIFY 5.5');
  });

  it('supports first-class v5.6.0 Astro MCP tools (recommend, background_code, component_code, recipe)', async () => {
    // 1. asciify_recommend across Astro / Starlight / View Transitions / ClientRouter / Astro island prompts
    for (const goal of [
      'Astro 5 hero background with zero client JS',
      'Starlight documentation hero shader',
      'Hero background with View Transitions and ClientRouter cleanup',
      'Astro island interactive ASCII veil',
    ]) {
      const recRes = await handler.handleRequest({
        jsonrpc: '2.0',
        id: 60,
        method: 'tools/call',
        params: { name: 'asciify_recommend', arguments: { goal } },
      }) as { result: { structuredContent?: { recommendations: { id: string; entry: string; nextToolCall: { tool: string; arguments: { id: string } } }[] } } };
      const top = recRes.result.structuredContent?.recommendations[0];
      expect(top?.id, goal).toBe('astro-setup');
      expect(top?.entry, goal).toBe('asciify-engine/astro');
      expect(top?.nextToolCall, goal).toEqual({ tool: 'asciify_recipe', arguments: { id: 'astro-setup' } });
    }

    // 2. asciify_background_code({ preset: 'shaderArcs', framework: 'astro' })
    const bgRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 61,
      method: 'tools/call',
      params: { name: 'asciify_background_code', arguments: { preset: 'shaderArcs', framework: 'astro' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(bgRes.result.isError).toBeUndefined();
    const bgText = bgRes.result.content[0].text;
    expect(bgText).toContain("from 'asciify-engine/astro'");
    expect(bgText).toContain('astroHeroAttrs');
    expect(bgText).toContain('initAsciifyAstro');
    expect(bgText).toContain('registerAsciifyElements');

    // 3. asciify_component_code({ component: 'silk-veil', framework: 'astro' })
    const compRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 62,
      method: 'tools/call',
      params: { name: 'asciify_component_code', arguments: { component: 'silk-veil', framework: 'astro' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(compRes.result.isError).toBeUndefined();
    const compText = compRes.result.content[0].text;
    expect(compText).toContain("from 'asciify-engine/astro'");
    expect(compText).toContain('mountAsciifyAstro');
    expect(compText).toContain('onAstroPageLoad');
    expect(compText).toContain('silkVeil');

    // 4. asciify_recipe({ id: 'astro-setup' }) & asciify://recipe/astro-setup resource
    const recipeRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 63,
      method: 'tools/call',
      params: { name: 'asciify_recipe', arguments: { id: 'astro-setup' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(recipeRes.result.isError).toBeUndefined();
    const recipeText = recipeRes.result.content[0].text;
    expect(recipeText).toContain("from 'asciify-engine/astro'");
    expect(recipeText).toContain('astroHeroAttrs');
    expect(recipeText).toContain('initAsciifyAstro');
    expect(recipeText).toContain('transition:persist');
    expect(recipeText).toContain('onAstroPageLoad');
    expect(recipeText).toContain('mountAstroHero');
    expect(recipeText).toContain('mountAsciifyAstro');
    expect(recipeText).toContain('registerAsciifyElements');
    expect(recipeText).toContain('<ascii-hero');

    const recipeUriRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 64,
      method: 'resources/read',
      params: { uri: 'asciify://recipe/astro-setup' },
    }) as { result: { contents: { mimeType: string; text: string }[] } };
    expect(recipeUriRes.result.contents[0].mimeType).toBe('text/markdown');
    expect(recipeUriRes.result.contents[0].text).toContain('astroHeroAttrs');
  });
});
