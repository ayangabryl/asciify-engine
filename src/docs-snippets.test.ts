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
  generateComponentCode,
} from './mcp';

const ENGINE_ROOT = resolve(__dirname, '..');
const SKILL_MD_PATH = resolve(ENGINE_ROOT, 'skills/asciify-engine/SKILL.md');
const MCP_TS_PATH = resolve(ENGINE_ROOT, 'src/mcp.ts');
const ASTRO_TS_PATH = resolve(ENGINE_ROOT, 'src/astro.ts');
const SOLID_TS_PATH = resolve(ENGINE_ROOT, 'src/solid.ts');
const ELEMENTS_TS_PATH = resolve(ENGINE_ROOT, 'src/elements.ts');
const SITE_REGISTRY_PATH = resolve(ENGINE_ROOT, '../site/public/r/registry.json');

const EXPECTED_SOLID_EXPORTS = [
  'createAsciify',
  'createAsciiBackground',
  'createAsciiField',
  'asciiBackground',
  'asciiHero',
  'asciiField',
  'asciify',
  'AsciiBackground',
  'AsciiHero',
  'AsciiField',
  'Asciify',
  'createAsciifyComponent',
  'preloadBackground',
] as const;

const EXPECTED_ELEMENTS_EXPORTS = [
  'registerAsciifyElements',
  'preloadBackground',
] as const;

const EXPECTED_ASTRO_EXPORTS = [
  'astroBackgroundAttrs',
  'astroHeroAttrs',
  'astroFieldAttrs',
  'isAstroPersisted',
  'initAsciifyAstro',
  'hydrateAsciifyAstro',
  'onAstroPageLoad',
  'mountAstroBackground',
  'mountAstroHero',
  'mountAstroField',
  'mountAsciifyAstro',
  'createAsciifyBinding',
  'registerAsciifyElements',
  'preloadBackground',
] as const;

function extractNamedValueImports(source: string, specifier: string): string[] {
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`import\\s*\\{([^}]+)\\}\\s*from\\s*['"]${escaped}['"]`, 'g');
  const names: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    for (const part of m[1].split(',')) {
      const trimmed = part.trim();
      if (!trimmed || /^type\s+/.test(trimmed)) continue;
      const cleaned = trimmed.split(/\s+as\s+/)[0]?.trim();
      if (cleaned) names.push(cleaned);
    }
  }
  return names;
}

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
  'dual-reality',
  'variable-copy',
  'morph-hero',
  'image-accordion',
  'ascii-video',
  'ascii-dropzone',
  'ascii-disintegrate',
  'ascii-chart',
  'ai-thinking',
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
  it('enforces SKILL.md frontmatter description ~320-380 trigger chars, <= 1024 spec limit, and license: MIT', () => {
    const skillMd = readFileSync(SKILL_MD_PATH, 'utf8');
    const description = parseFrontmatterDescription(skillMd);
    expect(description.length).toBeGreaterThanOrEqual(280);
    expect(
      description.length,
      `SKILL.md frontmatter description is ${description.length} chars (must be concise trigger ~320-360 chars, <= 1024)`,
    ).toBeLessThanOrEqual(400);
    expect(skillMd).toMatch(/^---[\s\S]*\nlicense:\s*MIT\r?\n[\s\S]*---/);
  });

  it('keeps every MCP_SHADCN_ITEMS entry and MCP_SHADCN_REGISTRY value a valid non-404 shadcn slug', () => {
    const expectedSlugs = new Set<string>(PUBLISHED_SHADCN_SLUGS);
    expect(new Set(MCP_SHADCN_ITEMS)).toEqual(expectedSlugs);
    expect(MCP_SHADCN_ITEMS).toHaveLength(27);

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

    // v5.7.0 counts, entry points, recipes, and native Vue/Svelte/Angular/Astro/Solid/Elements/shadcn codegen
    expect(MCP_DEFAULT_VERSION).toBe('5.7.0');
    expect(MCP_ENTRY_POINTS).toHaveLength(26);
    expect(MCP_ENTRY_POINTS).toEqual(expect.arrayContaining([
      'asciify-engine/vue',
      'asciify-engine/svelte',
      'asciify-engine/angular',
      'asciify-engine/astro',
      'asciify-engine/solid',
      'asciify-engine/elements',
      'asciify-engine/elements/auto',
    ]));
    expect(MCP_RECIPES).toHaveLength(22);

    const solidElemRecipe = findRecipe('solid-elements-setup');
    expect(solidElemRecipe?.code).toContain("from 'asciify-engine/solid'");
    expect(solidElemRecipe?.code).toContain("from 'asciify-engine/elements'");
    expect(solidElemRecipe?.code).toContain('https://esm.sh/asciify-engine/elements/auto');

    const solidBgCode = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'solid' });
    expect(solidBgCode.ok && solidBgCode.text).toContain("from 'asciify-engine/solid'");
    const elemBgCode = generateBackgroundCode({ preset: 'halo', finish: 'silk', framework: 'elements' });
    expect(elemBgCode.ok && elemBgCode.text).toContain("from 'asciify-engine/elements'");
    const shadcnBgCode = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'shadcn' });
    expect(shadcnBgCode.ok && shadcnBgCode.text).toContain("from '@/components/asciify/ascii-hero'");
    expect(shadcnBgCode.ok && shadcnBgCode.text).not.toContain("from 'asciify-engine/react'");

    const shadcnDualCode = generateComponentCode({ component: 'dual-reality', framework: 'shadcn' });
    expect(shadcnDualCode.ok && shadcnDualCode.text).toContain("from '@/components/asciify/dual-reality'");
    expect(shadcnDualCode.ok && shadcnDualCode.text).not.toContain('as never');

    // Verify the 4 new AEO skill reference files exist and backgrounds-index.md stays concise (<10 KB)
    for (const refName of ['python.md', 'compare.md', 'agents-mcp.md', 'backgrounds-index.md']) {
      const refPath = resolve(ENGINE_ROOT, 'skills/asciify-engine/references', refName);
      expect(existsSync(refPath), `Missing skills/asciify-engine/references/${refName}`).toBe(true);
    }
    const bgIndexSize = readFileSync(resolve(ENGINE_ROOT, 'skills/asciify-engine/references/backgrounds-index.md'), 'utf8').length;
    expect(bgIndexSize).toBeLessThan(10_240);

    const fwRecipe = findRecipe('vue-svelte-angular-setup');
    expect(fwRecipe?.code).toContain("from 'asciify-engine/vue'");
    expect(fwRecipe?.code).toContain("from 'asciify-engine/svelte'");
    expect(fwRecipe?.code).toContain("from 'asciify-engine/angular'");
    expect(fwRecipe?.code).toContain('createAsciiBackgroundController');
    expect(fwRecipe?.code).toContain('registerAsciifyElements');

    const astroRecipe = findRecipe('astro-setup');
    expect(astroRecipe?.code).toContain("from 'asciify-engine/astro'");
    expect(astroRecipe?.code).toContain('astroHeroAttrs');
    expect(astroRecipe?.code).toContain('initAsciifyAstro');
    expect(astroRecipe?.code).toContain('onAstroPageLoad');
    expect(astroRecipe?.code).toContain('mountAstroHero');
    expect(astroRecipe?.code).toContain('mountAsciifyAstro');
    expect(astroRecipe?.code).toContain('registerAsciifyElements');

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
    const astroHeroCode = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'astro' });
    expect(astroHeroCode.ok && astroHeroCode.text).toContain("from 'asciify-engine/astro'");
    expect(astroHeroCode.ok && astroHeroCode.text).toContain('astroHeroAttrs');
    expect(astroHeroCode.ok && astroHeroCode.text).toContain('initAsciifyAstro');
    const astroBgCode = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', clear: false, framework: 'astro' });
    expect(astroBgCode.ok && astroBgCode.text).toContain('astroBackgroundAttrs');
    const astroCompCode = generateComponentCode({ component: 'silk-veil', framework: 'astro' });
    expect(astroCompCode.ok && astroCompCode.text).toContain("from 'asciify-engine/astro'");
    expect(astroCompCode.ok && astroCompCode.text).toContain('mountAsciifyAstro');
    expect(astroCompCode.ok && astroCompCode.text).toContain('onAstroPageLoad');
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

  it('verifies every Astro docs & MCP snippet import against src/astro.ts exports', async () => {
    const snippets: [string, string][] = [];
    const astroRecipe = findRecipe('astro-setup');
    if (astroRecipe) snippets.push(['recipe:astro-setup', astroRecipe.code]);

    const bgHero = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'astro' });
    if (bgHero.ok) snippets.push(['background_code:astro-hero', bgHero.text]);

    const bgPlain = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', clear: false, framework: 'astro' });
    if (bgPlain.ok) snippets.push(['background_code:astro-bg', bgPlain.text]);

    const compHero = generateComponentCode({ component: 'ascii-hero', framework: 'astro' });
    if (compHero.ok) snippets.push(['component_code:astro-hero', compHero.text]);

    const compVeil = generateComponentCode({ component: 'silk-veil', framework: 'astro' });
    if (compVeil.ok) snippets.push(['component_code:astro-silk-veil', compVeil.text]);

    for (const relDoc of ['README.md', 'skills/asciify-engine/SKILL.md', 'skills/asciify-engine/references/frameworks.md']) {
      const fullPath = resolve(ENGINE_ROOT, relDoc);
      if (existsSync(fullPath)) snippets.push([relDoc, readFileSync(fullPath, 'utf8')]);
    }

    const expectedSet = new Set<string>(EXPECTED_ASTRO_EXPORTS);
    const importedSymbols = new Set<string>();

    for (const [label, content] of snippets) {
      for (const sym of extractNamedValueImports(content, 'asciify-engine/astro')) {
        importedSymbols.add(sym);
        expect(
          expectedSet.has(sym),
          `Unknown import "${sym}" from "asciify-engine/astro" in ${label}`,
        ).toBe(true);
      }
    }

    expect(importedSymbols.size).toBeGreaterThan(0);

    // Cross-check live runtime exports of src/astro.ts whenever present
    if (existsSync(ASTRO_TS_PATH)) {
      const astroSpec = './astro';
      const astroMod = (await import(/* @vite-ignore */ astroSpec)) as Record<string, unknown>;
      for (const expectedExport of EXPECTED_ASTRO_EXPORTS) {
        expect(
          typeof astroMod[expectedExport],
          `src/astro.ts is missing expected export "${expectedExport}"`,
        ).toBe('function');
      }
      for (const sym of importedSymbols) {
        expect(
          sym in astroMod,
          `Astro snippet imports "${sym}" which is not exported by src/astro.ts`,
        ).toBe(true);
      }
    }
  });

  it('verifies every SolidJS & Elements docs/MCP snippet import against src/solid.ts & src/elements.ts exports', async () => {
    const snippets: [string, string][] = [];
    const seRecipe = findRecipe('solid-elements-setup');
    if (seRecipe) snippets.push(['recipe:solid-elements-setup', seRecipe.code]);

    const solidBg = generateBackgroundCode({ preset: 'shaderArcs', finish: 'hybrid', framework: 'solid' });
    if (solidBg.ok) snippets.push(['background_code:solid', solidBg.text]);

    const elemBg = generateBackgroundCode({ preset: 'halo', finish: 'silk', framework: 'elements' });
    if (elemBg.ok) snippets.push(['background_code:elements', elemBg.text]);

    const solidComp = generateComponentCode({ component: 'silk-veil', framework: 'solid' });
    if (solidComp.ok) snippets.push(['component_code:solid-silk-veil', solidComp.text]);

    for (const relDoc of ['skills/asciify-engine/references/frameworks.md', 'skills/asciify-engine/references/backgrounds-index.md']) {
      const fullPath = resolve(ENGINE_ROOT, relDoc);
      if (existsSync(fullPath)) snippets.push([relDoc, readFileSync(fullPath, 'utf8')]);
    }

    const solidExpected = new Set<string>(EXPECTED_SOLID_EXPORTS);
    const elemExpected = new Set<string>(EXPECTED_ELEMENTS_EXPORTS);
    for (const [label, content] of snippets) {
      for (const sym of extractNamedValueImports(content, 'asciify-engine/solid')) {
        expect(solidExpected.has(sym), `Unknown import "${sym}" from "asciify-engine/solid" in ${label}`).toBe(true);
      }
      for (const sym of extractNamedValueImports(content, 'asciify-engine/elements')) {
        expect(elemExpected.has(sym), `Unknown import "${sym}" from "asciify-engine/elements" in ${label}`).toBe(true);
      }
    }

    if (existsSync(SOLID_TS_PATH)) {
      const solidSpec = './solid';
      const solidMod = (await import(/* @vite-ignore */ solidSpec)) as Record<string, unknown>;
      for (const expectedExport of EXPECTED_SOLID_EXPORTS) {
        expect(typeof solidMod[expectedExport], `src/solid.ts missing export "${expectedExport}"`).toBe('function');
      }
    }
    if (existsSync(ELEMENTS_TS_PATH)) {
      const elemSpec = './elements';
      const elemMod = (await import(/* @vite-ignore */ elemSpec)) as Record<string, unknown>;
      for (const expectedExport of EXPECTED_ELEMENTS_EXPORTS) {
        expect(typeof elemMod[expectedExport], `src/elements.ts missing export "${expectedExport}"`).toBe('function');
      }
    }
  });
});
