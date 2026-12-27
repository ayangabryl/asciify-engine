import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildImageCliArgs, buildTextCliArgs, createStdioMcpHandler, MCP_IMAGE_TYPES, resolveCliScriptPath, sanitizeCliSource, serveMcp } from './mcp';
import {
  MCP_BACKGROUNDS,
  MCP_CLICKS,
  MCP_COMPONENTS,
  MCP_CURSORS,
  MCP_DITHER_ENGINES,
  MCP_ENTRY_POINTS,
  MCP_FINISHES,
  MCP_KIT_STYLES,
  MCP_PROMPTS,
  MCP_RECIPES,
  MCP_SHADCN_ITEMS,
} from '../mcp';
import { CHARACTER_SETS } from '../studio/characters';
import { SHADER_PALETTES } from '../kit/shader-palettes';

describe('asciify-engine stdio MCP server', () => {
  const handler = createStdioMcpHandler();

  it('negotiates protocol versions including 2025-11-25 and advertises tools, resources, and prompts', async () => {
    const res = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25' },
    }) as { result: { protocolVersion: string; capabilities: Record<string, unknown>; serverInfo: { name: string; version: string; websiteUrl?: string; icons?: unknown[] }; instructions: string } };
    expect(res.result.protocolVersion).toBe('2025-11-25');
    expect(res.result.serverInfo).toMatchObject({ name: 'asciify-engine', version: '5.9.2', websiteUrl: 'https://asciify.org' });
    expect(res.result.serverInfo.icons?.length).toBeGreaterThan(0);
    expect(res.result.capabilities).toHaveProperty('tools');
    expect(res.result.capabilities).toHaveProperty('resources');
    expect(res.result.capabilities).toHaveProperty('prompts');
    expect(res.result.capabilities).toHaveProperty('completions');
    expect(res.result.instructions).toContain('footer wordmarks');
  });

  it('lists all 16 stdio tools with MCP annotations, octant mode, and all 19 OKLab dither engines', async () => {
    const res = await handler.handleRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as {
      result: { tools: { name: string; annotations?: { readOnlyHint?: boolean }; inputSchema: { properties?: Record<string, { enum?: string[] }> } }[] };
    };
    const names = res.result.tools.map(t => t.name);
    expect(names).toEqual(expect.arrayContaining([
      'asciify_catalog',
      'asciify_recipe',
      'asciify_background_code',
      'asciify_component_code',
      'asciify_validate',
      'asciify_recommend',
      'asciify_dither_svg',
      'asciify_fix_diagram',
      'asciify_table',
      'asciify_box',
      'asciify_tree',
      'asciify_options',
      'asciify_docs',
      'asciify_image',
      'asciify_text',
      'asciify_background_frame',
    ]));
    expect(names).toHaveLength(16);

    const catalogTool = res.result.tools.find(t => t.name === 'asciify_catalog');
    expect(catalogTool?.annotations?.readOnlyHint).toBe(true);

    const imageTool = res.result.tools.find(t => t.name === 'asciify_image');
    expect(imageTool?.inputSchema.properties?.mode?.enum).toContain('octant');
    for (const algo of MCP_DITHER_ENGINES) {
      expect(imageTool?.inputSchema.properties?.dither?.enum).toContain(algo);
    }
    expect(buildImageCliArgs('photo.png', { mode: 'octant', dither: 'atkinson', color: true })).toEqual([
      'photo.png', '--mode', 'octant', '--dither', 'atkinson', '--color', '--still',
    ]);
    // Do NOT append --still when frames is explicitly requested!
    expect(buildImageCliArgs('loop.gif', { frames: 12 })).toEqual([
      'loop.gif', '--frames', '12',
    ]);
    expect(buildImageCliArgs('loop.gif', { frames: 12, format: 'text' })).toEqual([
      'loop.gif', '--frames', '12', '--format', 'text',
    ]);
    expect(buildImageCliArgs('torus', {
      palette: 'nord', yaw: 45, pitch: -15, zoom: 1.5, fov: 50, up: 'z', shade: 'toon', paint: '#ff8800', outline: 0.4, spin: 60, output: 'torus.svg',
    })).toEqual([
      'torus', '--palette', 'nord', '--yaw', '45', '--pitch', '-15', '--zoom', '1.5', '--fov', '50', '--up', 'z', '--shade', 'toon', '--paint', '#ff8800', '--outline', '0.4', '--spin', '60', '-o', 'torus.svg',
    ]);
    expect(buildTextCliArgs({
      text: 'HI', font: 'Small', width: 80, ink: '#111111', darkInk: '#eeeeee', background: 'transparent', fontSize: 16, light: true, title: 'Banner', format: 'svg',
    })).toEqual([
      '--text', 'HI', '--font', 'Small', '-w', '80', '--ink', '#111111', '--dark-ink', '#eeeeee', '--background', 'transparent', '--font-size', '16', '--light', '--title', 'Banner', '--format', 'svg',
    ]);

    const textToolDef = res.result.tools.find(t => t.name === 'asciify_text');
    for (const k of ['background', 'darkInk', 'fontSize', 'light', 'title']) {
      expect(textToolDef?.inputSchema.properties).toHaveProperty(k);
    }
    for (const k of ['palette', 'yaw', 'pitch', 'zoom', 'fov', 'up', 'shade', 'paint', 'outline', 'spin']) {
      expect(imageTool?.inputSchema.properties).toHaveProperty(k);
    }
    const bgFrameDef = res.result.tools.find(t => t.name === 'asciify_background_frame');
    for (const k of ['text', 'mark', 'glyphOrder', 'texture', 'contrast', 'brightness', 'gamma', 'cellAspect']) {
      expect(bgFrameDef?.inputSchema.properties).toHaveProperty(k);
    }
  });

  it('returns the full v5.7.0 catalog with structuredContent', async () => {
    const res = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'asciify_catalog', arguments: { section: 'all' } },
    }) as { result: { content: { text: string }[]; structuredContent?: Record<string, unknown> } };
    const data = JSON.parse(res.result.content[0].text);
    expect(res.result.structuredContent).toEqual(data);
    expect(data.counts.entryPoints).toBe(26);
    expect(data.counts.backgrounds).toBe(25);
    expect(data.counts.finishes).toBe(11);
    expect(data.counts.hovers).toBe(12);
    expect(data.counts.clicks).toBe(8);
    expect(data.counts.kitStyles).toBe(56);
    expect(data.counts.shaderPalettes).toBe(Object.keys(SHADER_PALETTES).length);
    expect(data.counts.charsets).toBe(Object.keys(CHARACTER_SETS).length);
    expect(data.counts.components).toBe(25);
    expect(data.counts.shadcnItems).toBe(27);
    expect(data.counts.recipes).toBe(22);
    expect(data.counts.prompts).toBe(10);
    expect(MCP_ENTRY_POINTS).toHaveLength(26);
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/astro');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/solid');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/elements');
    expect(MCP_ENTRY_POINTS).toContain('asciify-engine/elements/auto');
    expect(MCP_BACKGROUNDS).toHaveLength(25);
    expect(MCP_COMPONENTS).toHaveLength(25);
    expect(MCP_KIT_STYLES).toHaveLength(56);
    expect(MCP_SHADCN_ITEMS).toHaveLength(27);
    expect(MCP_FINISHES).toHaveLength(11);
    expect(MCP_CURSORS).toHaveLength(12);
    expect(MCP_CLICKS).toHaveLength(8);
    expect(MCP_RECIPES).toHaveLength(22);
    expect(MCP_PROMPTS).toHaveLength(10);
  });

  it('renders deterministic background frames locally via asciify_background_frame (text, svg, json, png, file output)', async () => {
    const textFrameA = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 50,
      method: 'tools/call',
      params: { name: 'asciify_background_frame', arguments: { preset: 'shaderArcs', cols: 24, rows: 10, frame: 15, fps: 30, seed: 42, format: 'text' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    const textFrameB = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 51,
      method: 'tools/call',
      params: { name: 'asciify_background_frame', arguments: { preset: 'shaderArcs', cols: 24, rows: 10, time: 0.5, seed: 42, format: 'text' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(textFrameA.result.isError).toBeUndefined();
    expect(textFrameA.result.content[0].text).toBe(textFrameB.result.content[0].text);
    expect(textFrameA.result.content[0].text.split('\n')).toHaveLength(10);

    const pngRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 52,
      method: 'tools/call',
      params: { name: 'asciify_background_frame', arguments: { preset: 'shaderPrism', width: 48, height: 24, finish: 'hybrid', ditherAlgorithm: 'atkinson', format: 'png' } },
    }) as { result: { content: { type: string; mimeType: string; data: string }[] } };
    expect(pngRes.result.content[0].type).toBe('image');
    expect(pngRes.result.content[0].mimeType).toBe('image/png');
    const pngBytes = Buffer.from(pngRes.result.content[0].data, 'base64');
    expect(Array.from(pngBytes.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const jsonRes = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 53,
      method: 'tools/call',
      params: { name: 'asciify_background_frame', arguments: { preset: 'topographic', cols: 20, rows: 8, format: 'json' } },
    }) as { result: { structuredContent?: { columns: number; rows: number; lines: string[] } } };
    expect(jsonRes.result.structuredContent?.columns).toBe(20);
    expect(jsonRes.result.structuredContent?.rows).toBe(8);

    const dir = await mkdtemp(join(tmpdir(), 'asciify-mcp-test-'));
    try {
      const outPath = join(dir, 'frame.svg');
      const written = await handler.handleRequest({
        jsonrpc: '2.0',
        id: 54,
        method: 'tools/call',
        params: { name: 'asciify_background_frame', arguments: { preset: 'halo', cols: 20, rows: 8, output: outPath } },
      }) as { result: { isError?: boolean; content: { text: string }[] } };
      expect(written.result.isError).toBeUndefined();
      expect(written.result.content[0].text).toContain('Wrote ');
      const svg = await readFile(outPath, 'utf8');
      expect(svg.startsWith('<svg ')).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }

    // Preserve leading space in custom charset density ramps (must NOT call .trim())!
    const spaceRamp = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 55,
      method: 'tools/call',
      params: { name: 'asciify_background_frame', arguments: { preset: 'halo', cols: 24, rows: 12, charset: ' .:-=+*#%@', format: 'text' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(spaceRamp.result.isError).toBeUndefined();
    expect(spaceRamp.result.content[0].text).toContain(' ');

    // Rejects invalid format instead of silently falling back to text
    const badFormat = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 56,
      method: 'tools/call',
      params: { name: 'asciify_background_frame', arguments: { preset: 'halo', format: 'webp' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(badFormat.result.isError).toBe(true);
    expect(badFormat.result.content[0].text).toContain('Unsupported `format`');

    // Accepts text, mark, glyphOrder, texture, contrast, brightness, gamma, cellAspect
    const styledFrame = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 57,
      method: 'tools/call',
      params: {
        name: 'asciify_background_frame',
        arguments: {
          preset: 'wordField',
          cols: 24,
          rows: 8,
          text: 'ASCIIFY',
          mark: 'glyph',
          glyphOrder: 'text',
          texture: 'ramp',
          contrast: 1.25,
          brightness: 0.05,
          gamma: 1.1,
          cellAspect: 1.8,
          format: 'json',
        },
      },
    }) as { result: { isError?: boolean; structuredContent?: { cellAspect: number; columns: number; rows: number } } };
    expect(styledFrame.result.isError).toBeUndefined();
    expect(styledFrame.result.structuredContent?.cellAspect).toBe(1.8);
    expect(styledFrame.result.structuredContent?.columns).toBe(24);
    expect(styledFrame.result.structuredContent?.rows).toBe(8);
  });

  it('resolves CLI script path relative to import.meta.url and guards null JSON-RPC requests in serveMcp', async () => {
    const cliPath = await resolveCliScriptPath();
    expect(cliPath).toMatch(/cli\.(js|ts)$/);

    const nullRes = await handler.handleRequest(null) as { jsonrpc: string; id: null; error: { code: number; message: string } };
    expect(nullRes).toEqual({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' },
    });

    const outLines: string[] = [];
    const input = Readable.from([
      'null\n',
      '[]\n',
      '[null]\n',
      '{not-json\n',
      '{"jsonrpc":"2.0","id":7,"method":"ping"}\n',
    ]);
    await serveMcp('5.7.1', { input, output: { write: chunk => outLines.push(chunk) } });
    const responses = outLines.map(l => JSON.parse(l) as { id: number | null; error?: { code: number; message: string }; result?: unknown });
    expect(responses).toHaveLength(5);
    expect(responses.filter(r => r.error?.code === -32600)).toHaveLength(3);
    expect(responses.filter(r => r.error?.code === -32700)).toHaveLength(1);
    expect(responses.find(r => r.id === 7)).toEqual({ jsonrpc: '2.0', id: 7, result: {} });
  });

  it('returns valid custom-hover-effect, ascii-canvas-editor, react-nextjs-setup, and remotion-video recipes', async () => {
    const custom = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 41,
      method: 'tools/call',
      params: { name: 'asciify_recipe', arguments: { id: 'custom-hover-effect' } },
    }) as { result: { content: { text: string }[] } };
    expect(custom.result.content[0].text).toContain('defineHover');
    expect(custom.result.content[0].text).toContain('defineClick');
    expect(custom.result.content[0].text).toContain('defineBackground');
    expect(custom.result.content[0].text).not.toContain('setEffectParams');

    const editor = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 42,
      method: 'tools/call',
      params: { name: 'asciify_recipe', arguments: { goal: 'build an ascii drawing editor with layers and undo' } },
    }) as { result: { content: { text: string }[] } };
    expect(editor.result.content[0].text).toContain('createAsciiCanvas');
    expect(editor.result.content[0].text).toContain('asciify-engine/canvas');

    const react = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 43,
      method: 'tools/call',
      params: { name: 'asciify_recipe', arguments: { id: 'react-nextjs-setup' } },
    }) as { result: { content: { text: string }[] } };
    expect(react.result.content[0].text).toContain('AsciiHero');

    const remotion = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 44,
      method: 'tools/call',
      params: { name: 'asciify_recipe', arguments: { id: 'remotion-video' } },
    }) as { result: { content: { text: string }[] } };
    expect(remotion.result.content[0].text).toContain('enableVideoRenderMode');

    const astro = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 45,
      method: 'tools/call',
      params: { name: 'asciify_recipe', arguments: { id: 'astro-setup' } },
    }) as { result: { content: { text: string }[] } };
    expect(astro.result.content[0].text).toContain("from 'asciify-engine/astro'");
    expect(astro.result.content[0].text).toContain('astroHeroAttrs');
    expect(astro.result.content[0].text).toContain('initAsciifyAstro');

    const astroBg = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 46,
      method: 'tools/call',
      params: { name: 'asciify_background_code', arguments: { preset: 'shaderArcs', framework: 'astro' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(astroBg.result.isError).toBeUndefined();
    expect(astroBg.result.content[0].text).toContain("from 'asciify-engine/astro'");
    expect(astroBg.result.content[0].text).toContain('astroHeroAttrs');
    expect(astroBg.result.content[0].text).toContain('initAsciifyAstro');

    const astroComp = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 47,
      method: 'tools/call',
      params: { name: 'asciify_component_code', arguments: { component: 'silk-veil', framework: 'astro' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(astroComp.result.isError).toBeUndefined();
    expect(astroComp.result.content[0].text).toContain("from 'asciify-engine/astro'");
    expect(astroComp.result.content[0].text).toContain('mountAsciifyAstro');
    expect(astroComp.result.content[0].text).toContain('onAstroPageLoad');

    const astroRec = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 48,
      method: 'tools/call',
      params: { name: 'asciify_recommend', arguments: { goal: 'Starlight Astro 5 hero with View Transitions ClientRouter' } },
    }) as { result: { structuredContent?: { recommendations: { id: string; entry: string }[] } } };
    expect(astroRec.result.structuredContent?.recommendations[0]).toMatchObject({
      id: 'astro-setup',
      entry: 'asciify-engine/astro',
    });
  });

  it('returns the background-respecting footer wordmark recipe with font-area hovers via id or free-text goal', async () => {
    const byId = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'asciify_recipe', arguments: { id: 'footer-wordmark' } },
    }) as { result: { content: { text: string }[] } };
    const text = byId.result.content[0].text;
    expect(text).toContain('wordmark');
    expect(text).toContain('transparent');
    expect(text).toContain("hover: 'fluid'");
    expect(text).toContain('document.fonts');

    const byGoal = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'asciify_recipe', arguments: { goal: 'footer asciify respects background with font hover' } },
    }) as { result: { content: { text: string }[] } };
    expect(byGoal.result.content[0].text).toContain('FooterWordmark');
  });

  it('validates and generates shader & hybrid background code across frameworks', async () => {
    const res = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'asciify_background_code',
        arguments: { preset: 'shaderArcs', finish: 'hybrid', palette: 'thermal-violet', charset: 'kanji', framework: 'nextjs' },
      },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(res.result.isError).toBeUndefined();
    const out = res.result.content[0].text;
    expect(out).toContain("'use client';");
    expect(out).toContain('<AsciiHero');
    expect(out).toContain('shaderArcs');
    expect(out).toContain('"hybrid"');
    expect(out).toContain('"thermal-violet"');
    expect(out).toContain('"kanji"');

    const bad = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'asciify_background_code', arguments: { preset: 'nonexistentPreset' } },
    }) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(bad.result.isError).toBe(true);
  });

  it('generates zero-WebGL SVG & CSS dither patterns in-process with structuredContent', async () => {
    const res = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'asciify_dither_svg', arguments: { kind: 'blue-noise', ink: '#f4f3ef', paper: '#08090c', density: 0.3, scale: 2 } },
    }) as { result: { content: { text: string }[]; structuredContent?: { svg: string } } };
    const parsed = JSON.parse(res.result.content[0].text);
    expect(parsed.svg).toContain('<svg ');
    expect(parsed.dataUri).toContain('data:image/svg+xml,');
    expect(parsed.css.backgroundRepeat).toBe('repeat');
    expect(res.result.structuredContent?.svg).toBe(parsed.svg);
  });

  it('exposes shipped skill, reference docs, URI templates, and recipe/preset resources', async () => {
    const listed = await handler.handleRequest({ jsonrpc: '2.0', id: 9, method: 'resources/list' }) as { result: { resources: { uri: string }[] } };
    const uris = listed.result.resources.map(r => r.uri);
    expect(uris).toContain('asciify://skill');
    expect(uris).toContain('asciify://catalog');
    expect(uris).toContain('asciify://docs/components');

    const templates = await handler.handleRequest({ jsonrpc: '2.0', id: 91, method: 'resources/templates/list' }) as {
      result: { resourceTemplates: { uriTemplate: string }[] };
    };
    expect(templates.result.resourceTemplates.map(t => t.uriTemplate)).toEqual([
      'asciify://docs/{topic}',
      'asciify://recipe/{id}',
      'asciify://preset/{id}',
    ]);

    const skill = await handler.handleRequest({ jsonrpc: '2.0', id: 10, method: 'resources/read', params: { uri: 'asciify://skill' } }) as { result: { contents: { text: string }[] } };
    expect(skill.result.contents[0].text).toContain('# Asciify Engine');

    const docs = await handler.handleRequest({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'asciify_docs', arguments: { topic: 'components' } } }) as { result: { content: { text: string }[] } };
    expect(docs.result.content[0].text).toContain('streamText');
  });

  it('lists and resolves built-in MCP prompts including setup-asciify-mcp, add-footer-wordmark, add-dither-effect, and add-remotion-ascii', async () => {
    const listed = await handler.handleRequest({ jsonrpc: '2.0', id: 12, method: 'prompts/list' }) as { result: { prompts: { name: string }[] } };
    expect(listed.result.prompts.map(p => p.name)).toEqual(MCP_PROMPTS.map(p => p.name));
    expect(listed.result.prompts).toHaveLength(10);

    const completed = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 121,
      method: 'completion/complete',
      params: { ref: { type: 'ref/resource', uri: 'asciify://docs/{topic}' }, argument: { name: 'topic', value: 'py' } },
    }) as { result: { completion: { values: string[] } } };
    expect(completed.result.completion.values).toContain('python');

    const got = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 13,
      method: 'prompts/get',
      params: { name: 'add-footer-wordmark', arguments: { brand: 'acme', hover: 'fluid' } },
    }) as { result: { messages: { content: { text: string } }[] } };
    expect(got.result.messages[0].content.text).toContain('footer-wordmark');
    expect(got.result.messages[0].content.text).toContain('"acme"');
  });

  it('runs diagram tools, supports HEIC MIME mapping, and prevents CLI flag injection', async () => {
    const fixed = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: { name: 'asciify_fix_diagram', arguments: { text: '┌────┐\n│ hi  │\n└────┘' } },
    }) as { result: { content: { text: string }[] } };
    expect(fixed.result.content[0].text).toContain('│ hi │');

    expect(MCP_IMAGE_TYPES['image/heic']).toBe('.heic');
    expect(MCP_IMAGE_TYPES['image/heif']).toBe('.heif');
    expect(sanitizeCliSource('-o')).not.toBe('-o');
    expect(sanitizeCliSource('-')).toBeNull();
    expect(sanitizeCliSource('torus')).toBe('torus');
    expect(sanitizeCliSource('https://example.com/a.png')).toBe('https://example.com/a.png');

    // Notifications return null (no JSON-RPC response written)
    expect(await handler.handleRequest({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
  });
});
