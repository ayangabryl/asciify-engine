import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MCP_BACKGROUNDS,
  MCP_DEFAULT_VERSION,
  MCP_ENTRY_POINTS,
  MCP_RECIPES,
  MCP_SHADCN_ITEMS,
  MCP_SHADCN_REGISTRY,
  findRecipe,
  generateBackgroundCode,
} from './mcp';

const ENGINE_ROOT = resolve(__dirname, '..');
const SKILL_MD_PATH = resolve(ENGINE_ROOT, 'skills/asciify-engine/SKILL.md');
const MCP_TS_PATH = resolve(ENGINE_ROOT, 'src/mcp.ts');
const SITE_REGISTRY_PATH = resolve(ENGINE_ROOT, '../site/public/r/registry.json');

const PUBLISHED_SHADCN_SLUGS = [
  'ascii-hero',
  'asciify-background',
  'asciify-globe',
  'dither-gradient',
  'dither-image',
  'dither-pattern',
  'dither-studio',
  'wave-transition',
  'wrapped-field',
  'silk-veil',
  'voice-orb',
  'text-decode',
  'ascii-wordmark',
  'ascii-compare',
  'spatial-relight',
  'luxury-field',
  'glyph-odometer',
  'stream-text',
] as const;

function parseFrontmatterDescription(markdown: string): string {
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!fmMatch) throw new Error('SKILL.md is missing YAML frontmatter');
  const lines = fmMatch[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^description:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const raw = m[1].trim();
    if (raw === '>' || raw === '|' || raw === '>-' || raw === '|-') {
      const block: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        if (/^[ \t]+/.test(lines[j])) block.push(lines[j].trim());
        else if (lines[j].trim() === '') block.push('');
        else break;
      }
      return block.join(raw.startsWith('>') ? ' ' : '\n').trim();
    }
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
      return raw.slice(1, -1).replace(/\\"/g, '"');
    }
    return raw;
  }
  throw new Error('SKILL.md frontmatter is missing `description:`');
}

describe('docs & MCP snippets CI guardrails', () => {
  it('enforces SKILL.md frontmatter description length <= 1024 characters', () => {
    const skillMd = readFileSync(SKILL_MD_PATH, 'utf8');
    const description = parseFrontmatterDescription(skillMd);
    expect(description.length).toBeGreaterThan(0);
    expect(
      description.length,
      `SKILL.md frontmatter description is ${description.length} chars (must be <= 1024)`,
    ).toBeLessThanOrEqual(1024);
  });

  it('keeps every MCP_SHADCN_ITEMS entry and MCP_SHADCN_REGISTRY value a valid non-404 shadcn slug', () => {
    const expectedSlugs = new Set<string>(PUBLISHED_SHADCN_SLUGS);
    expect(new Set(MCP_SHADCN_ITEMS)).toEqual(expectedSlugs);
    expect(MCP_SHADCN_ITEMS).toHaveLength(18);

    for (const [key, slug] of Object.entries(MCP_SHADCN_REGISTRY)) {
      expect(expectedSlugs.has(slug), `MCP_SHADCN_REGISTRY["${key}"] -> "${slug}" is not a published slug`).toBe(true);
    }

    // Cross-check 100% against site/public/r/registry.json whenever the sibling site checkout exists locally
    if (existsSync(SITE_REGISTRY_PATH)) {
      const registry = JSON.parse(readFileSync(SITE_REGISTRY_PATH, 'utf8')) as {
        items: { name: string }[];
      };
      const registrySlugs = new Set(registry.items.map(item => item.name));
      expect(new Set(MCP_SHADCN_ITEMS)).toEqual(registrySlugs);
      for (const [key, slug] of Object.entries(MCP_SHADCN_REGISTRY)) {
        expect(
          registrySlugs.has(slug),
          `MCP_SHADCN_REGISTRY["${key}"] -> "${slug}" is missing from site/public/r/registry.json`,
        ).toBe(true);
      }
    }
  });

  it('contains zero broken snippet patterns or 404 shadcn URLs across src/mcp.ts', () => {
    const mcpSource = readFileSync(MCP_TS_PATH, 'utf8');

    const forbiddenPatterns: readonly [string, RegExp][] = [
      ['hex tint string (use color + numeric tint)', /tint:\s*['"]#/],
      ['drawRect style option (use border)', /drawRect\([^)]*style:/],
      ['positional string addLayer (use options object)', /addLayer\(\s*['"]/],
      ['404 hero-background.json URL', /hero-background\.json/],
      ['404 dither-glow.json URL', /dither-glow\.json/],
      ['404 ascii-globe.json URL', /ascii-globe\.json/],
      ['404 wordmark.json URL', /wordmark\.json/],
      ['404 voice-field.json URL', /voice-field\.json/],
      ['404 thinking.json URL', /thinking\.json/],
      ['orb.speak(arg) (speak takes 0 args; use orb.speak(); orb.level(n))', /orb\.speak\([^)\s]/],
    ];

    for (const [label, pattern] of forbiddenPatterns) {
      expect(mcpSource, `Found forbidden pattern (${label}) in src/mcp.ts`).not.toMatch(pattern);
    }

    // Verify corrected recipe metadata & shader defaults stay accurate
    const pythonRecipe = findRecipe('cli-python-server');
    expect(pythonRecipe?.notes.join('\n')).not.toMatch(/banner rendering/i);
    expect(pythonRecipe?.code).toContain('to_ascii_grid');
    expect(pythonRecipe?.code).toContain('to_block_grid');
    expect(pythonRecipe?.code).toContain('dither_pixels');
    expect(pythonRecipe?.code).toContain('to_unicode_shape_grid');
    expect(pythonRecipe?.code).toContain('create_ascii_canvas');

    // v5.5.0 counts, entry points, recipes, and native Vue/Svelte/Angular/Web Components codegen
    expect(MCP_DEFAULT_VERSION).toBe('5.5.0');
    expect(MCP_ENTRY_POINTS).toHaveLength(22);
    expect(MCP_ENTRY_POINTS).toEqual(expect.arrayContaining([
      'asciify-engine/vue',
      'asciify-engine/svelte',
      'asciify-engine/angular',
    ]));
    expect(MCP_RECIPES).toHaveLength(20);

    const fwRecipe = findRecipe('vue-svelte-angular-setup');
    expect(fwRecipe?.code).toContain("from 'asciify-engine/vue'");
    expect(fwRecipe?.code).toContain("from 'asciify-engine/svelte'");
    expect(fwRecipe?.code).toContain("from 'asciify-engine/angular'");
    expect(fwRecipe?.code).toContain('createAsciiBackgroundController');
    expect(fwRecipe?.code).toContain('registerAsciifyElements');

    const pyOctantRecipe = findRecipe('python-oklab-octants');
    expect(pyOctantRecipe?.code).toContain('to_block_grid');
    expect(pyOctantRecipe?.code).toContain('mode="octant"');
    expect(pyOctantRecipe?.code).toContain('dither_pixels');
    expect(pyOctantRecipe?.code).toContain('create_ascii_canvas');
    expect(pyOctantRecipe?.code).toContain('asciify-py');

    const vueCode = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'vue' });
    expect(vueCode.ok && vueCode.text).toContain("from 'asciify-engine/vue'");
    const svelteCode = generateBackgroundCode({ preset: 'shaderPrism', finish: 'grain', framework: 'svelte' });
    expect(svelteCode.ok && svelteCode.text).toContain('use:asciiBackground={{');
    const angularCode = generateBackgroundCode({ preset: 'halo', finish: 'silk', framework: 'angular' });
    expect(angularCode.ok && angularCode.text).toContain('createAsciiBackgroundController');
    const wcCode = generateBackgroundCode({ preset: 'halo', finish: 'silk', framework: 'web-components' });
    expect(wcCode.ok && wcCode.text).toContain('<ascii-background');

    const silkRecipe = findRecipe('silk-veil-reveal');
    expect(silkRecipe?.code).toContain("'wake' | 'ripple' | 'none'");
    expect(silkRecipe?.code).toContain("'ripple' | 'crystallize' | 'none'");

    const shaderDefaults = Object.fromEntries(
      MCP_BACKGROUNDS.filter(b => b.group === 'shaders').map(b => [b.id, { finish: b.defaultFinish, palette: b.defaultPalette }]),
    );
    expect(shaderDefaults).toEqual({
      shaderArcs: { finish: 'grain', palette: 'thermal-violet' },
      shaderThermal: { finish: 'grain', palette: 'thermal-lime' },
      shaderPrism: { finish: 'grain', palette: 'thermal-prism' },
      shaderRibbon: { finish: 'hybrid', palette: 'wrapped-acid' },
      shaderGrain: { finish: 'grain', palette: 'riso-vermilion' },
      shaderTopo: { finish: 'ascii', palette: 'wrapped-solar' },
      shaderZine: { finish: 'halftone', palette: 'aurora' },
    });
  });
});
