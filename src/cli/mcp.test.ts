import { describe, expect, it } from 'vitest';
import { createStdioMcpHandler, MCP_IMAGE_TYPES, sanitizeCliSource } from './mcp';
import { MCP_BACKGROUNDS, MCP_CLICKS, MCP_COMPONENTS, MCP_CURSORS, MCP_FINISHES, MCP_PROMPTS, MCP_RECIPES } from '../mcp';

describe('asciify-engine MCP server', () => {
  const handler = createStdioMcpHandler('5.2.0');

  it('negotiates protocol versions including 2025-11-25 and advertises tools, resources, and prompts', async () => {
    const res = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25' },
    }) as { result: { protocolVersion: string; capabilities: Record<string, unknown>; serverInfo: { name: string; version: string }; instructions: string } };
    expect(res.result.protocolVersion).toBe('2025-11-25');
    expect(res.result.serverInfo).toMatchObject({ name: 'asciify-engine', version: '5.2.0' });
    expect(res.result.capabilities).toHaveProperty('tools');
    expect(res.result.capabilities).toHaveProperty('resources');
    expect(res.result.capabilities).toHaveProperty('prompts');
    expect(res.result.instructions).toContain('footer wordmarks');
  });

  it('lists all 12 stdio tools with MCP annotations for safe auto-approval', async () => {
    const res = await handler.handleRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as { result: { tools: { name: string; annotations?: { readOnlyHint?: boolean } }[] } };
    const names = res.result.tools.map(t => t.name);
    expect(names).toEqual(expect.arrayContaining([
      'asciify_catalog',
      'asciify_recipe',
      'asciify_background_code',
      'asciify_dither_svg',
      'asciify_fix_diagram',
      'asciify_table',
      'asciify_box',
      'asciify_tree',
      'asciify_options',
      'asciify_docs',
      'asciify_image',
      'asciify_text',
    ]));
    const catalogTool = res.result.tools.find(t => t.name === 'asciify_catalog');
    expect(catalogTool?.annotations?.readOnlyHint).toBe(true);
  });

  it('returns the full v5.2 catalog (25 backgrounds, 11 finishes, 12 hovers, 8 clicks, 20 palettes, 23 charsets, 20 components, 13 recipes)', async () => {
    const res = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'asciify_catalog', arguments: { section: 'all' } },
    }) as { result: { content: { text: string }[] } };
    const data = JSON.parse(res.result.content[0].text);
    expect(data.counts.backgrounds).toBe(25);
    expect(data.counts.finishes).toBe(11);
    expect(data.counts.hovers).toBe(12);
    expect(data.counts.clicks).toBe(8);
    expect(data.counts.shaderPalettes).toBe(20);
    expect(data.counts.charsets).toBe(23);
    expect(data.counts.components).toBe(20);
    expect(data.counts.recipes).toBe(MCP_RECIPES.length);
    expect(MCP_BACKGROUNDS).toHaveLength(25);
    expect(MCP_COMPONENTS).toHaveLength(20);
    expect(MCP_FINISHES).toHaveLength(11);
    expect(MCP_CURSORS).toHaveLength(12);
    expect(MCP_CLICKS).toHaveLength(8);
  });

  it('returns valid custom-hover-effect, ascii-canvas-editor, and react-nextjs-setup recipes', async () => {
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

  it('generates zero-WebGL SVG & CSS dither patterns in-process', async () => {
    const res = await handler.handleRequest({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'asciify_dither_svg', arguments: { kind: 'blue-noise', ink: '#f4f3ef', paper: '#08090c', density: 0.3, scale: 2 } },
    }) as { result: { content: { text: string }[] } };
    const parsed = JSON.parse(res.result.content[0].text);
    expect(parsed.svg).toContain('<svg ');
    expect(parsed.dataUri).toContain('data:image/svg+xml,');
    expect(parsed.css.backgroundRepeat).toBe('repeat');
  });

  it('exposes shipped skill & reference docs via resources/list, resources/read, and asciify_docs', async () => {
    const listed = await handler.handleRequest({ jsonrpc: '2.0', id: 9, method: 'resources/list' }) as { result: { resources: { uri: string }[] } };
    const uris = listed.result.resources.map(r => r.uri);
    expect(uris).toContain('asciify://skill');
    expect(uris).toContain('asciify://catalog');
    expect(uris).toContain('asciify://docs/components');

    const skill = await handler.handleRequest({ jsonrpc: '2.0', id: 10, method: 'resources/read', params: { uri: 'asciify://skill' } }) as { result: { contents: { text: string }[] } };
    expect(skill.result.contents[0].text).toContain('# Asciify Engine');

    const docs = await handler.handleRequest({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'asciify_docs', arguments: { topic: 'components' } } }) as { result: { content: { text: string }[] } };
    expect(docs.result.content[0].text).toContain('streamText');
  });

  it('lists and resolves built-in MCP prompts including setup-asciify-mcp and add-footer-wordmark', async () => {
    const listed = await handler.handleRequest({ jsonrpc: '2.0', id: 12, method: 'prompts/list' }) as { result: { prompts: { name: string }[] } };
    expect(listed.result.prompts.map(p => p.name)).toEqual(MCP_PROMPTS.map(p => p.name));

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
