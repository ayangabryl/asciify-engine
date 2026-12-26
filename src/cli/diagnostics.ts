import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { FIELD_MARKS, FIELD_SURFACES } from '../field/field-model';
import { SHADER_PALETTES } from '../kit/shader-palettes';
import {
  MCP_BACKGROUNDS,
  MCP_DITHER_ENGINES,
  MCP_DITHER_PATTERNS,
  validateAsciify,
  type Json,
} from '../mcp';
import { MODEL_SHAPES } from '../model/shapes';
import { CHARACTER_SETS } from '../studio/characters';
import { STUDIO_PALETTES } from '../studio/model';
import { PALETTES } from '../taxonomy';
import { CliError } from './args';
import { BANNER_FONTS } from './banner';
import { readStreamText, resolveIo, type CliIo } from './io';
import { createDiskDocsProvider } from './mcp';
import { terminalColors, terminalIsLight, terminalSize } from './terminal';

/* `list`, `doctor`, `validate`, and `init` subcommands for asciify-engine CLI. */

export const LIST_CATEGORIES = ['presets', 'palettes', 'charsets', 'finishes', 'dithers', 'marks', 'fonts', 'shapes'] as const;
export type ListCategory = (typeof LIST_CATEGORIES)[number];

const LIST_ALIASES: Record<string, ListCategory> = {
  presets: 'presets', preset: 'presets', backgrounds: 'presets', background: 'presets', bg: 'presets',
  palettes: 'palettes', palette: 'palettes',
  charsets: 'charsets', charset: 'charsets', characters: 'charsets',
  finishes: 'finishes', finish: 'finishes', surfaces: 'finishes', surface: 'finishes',
  dithers: 'dithers', dither: 'dithers', algorithms: 'dithers',
  marks: 'marks', mark: 'marks',
  fonts: 'fonts', font: 'fonts', banners: 'fonts', figlet: 'fonts',
  shapes: 'shapes', shape: 'shapes', models: 'shapes',
};

export const LIST_USAGE = [
  'Usage: asciify-engine list [category] [--json]',
  '',
  'Categories:',
  '  presets     All 25 generative background presets',
  '  palettes    All unified, shader, and studio color palettes',
  '  charsets    All 31 curated character sets',
  '  finishes    All 11 unified surface finishes',
  '  dithers     All 19 OKLab dither engines + 6 SVG pattern kinds',
  '  marks       All 23 GPU cell marks (incl. 2×4 braille & octant)',
  '  fonts       All 31 built-in FIGlet banner fonts',
  '  shapes      All built-in 3D primitive shapes',
  '',
  'Options:',
  '  --json      Print machine-readable JSON without truncation.',
  '  -h, --help  Show this help.',
  '',
].join('\n');

export const DOCTOR_USAGE = [
  'Usage: asciify-engine doctor [--json]',
  '',
  'Checks Node.js version, ffmpeg/ffprobe, optional sharp, terminal color/theme detection, and MCP readiness.',
  '',
  'Options:',
  '  --json      Print machine-readable JSON diagnostics.',
  '  -h, --help  Show this help.',
  '',
].join('\n');

export const VALIDATE_USAGE = [
  'Usage: asciify-engine validate <config.json|-> [--json]',
  '',
  'Validates an Asciify configuration JSON (or code snippet) via validateAsciify().',
  'Exits 0 when valid, 1 when errors are found.',
  '',
  'Options:',
  '  --json      Print structured { valid, errors, warnings, suggestions } JSON.',
  '  -h, --help  Show this help.',
  '',
].join('\n');

export const INIT_USAGE = [
  'Usage: asciify-engine init [--client cursor|vscode|claude|codex|shadcn|all] [--yes] [--json]',
  '',
  'Detects your project framework from package.json and outputs (or writes with --yes)',
  'ready-to-use MCP client configs and the @asciify shadcn registry entry.',
  '',
  'Options:',
  '  --client <name>   cursor, vscode, claude, codex, shadcn, or all (default: all).',
  '                    Accepts a comma-separated list (e.g. cursor,shadcn).',
  '  -y, --yes         Write/merge the generated config files into the project.',
  '  --cwd <dir>       Target project directory (default: current working directory).',
  '  --json            Print machine-readable JSON output.',
  '  -h, --help        Show this help.',
  '',
].join('\n');

function buildCatalogData() {
  const presets = MCP_BACKGROUNDS.map(b => ({
    id: b.id,
    name: b.name,
    group: b.group,
    defaultFinish: b.defaultFinish,
    ...(b.defaultPalette ? { defaultPalette: b.defaultPalette } : {}),
    defaultCursor: b.defaultCursor,
    summary: b.summary,
  }));

  const unifiedPalettes = Object.entries(PALETTES).map(([id, stops]) => ({ id, group: 'unified' as const, stops: [...stops] }));
  const shaderPalettes = Object.entries(SHADER_PALETTES).map(([id, stops]) => ({ id, group: 'shader' as const, stops: [...stops] }));
  const studioPalettes = Object.entries(STUDIO_PALETTES).map(([id, stops]) => ({ id, group: 'studio' as const, stops: [...stops] }));
  const allPaletteNames = Array.from(new Set([
    ...Object.keys(PALETTES),
    ...Object.keys(SHADER_PALETTES),
    ...Object.keys(STUDIO_PALETTES),
  ]));

  const charsets = Object.entries(CHARACTER_SETS).map(([id, entry]) => ({
    id,
    label: entry.label,
    chars: entry.chars,
  }));

  const finishes = [...FIELD_SURFACES];
  const dithers = [...MCP_DITHER_ENGINES];
  const ditherPatterns = [...MCP_DITHER_PATTERNS];
  const marks = [...FIELD_MARKS];
  const fonts = [...BANNER_FONTS];
  const shapes = [...MODEL_SHAPES];

  return {
    presets,
    palettes: {
      unified: unifiedPalettes,
      shader: shaderPalettes,
      studio: studioPalettes,
      all: allPaletteNames,
    },
    charsets,
    finishes,
    dithers,
    ditherPatterns,
    marks,
    fonts,
    shapes,
  };
}

export async function runListCommand(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  let categoryRaw: string | null = null;
  let asJson = false;

  while (args.length) {
    const a = args.shift()!;
    switch (a) {
      case '-h': case '--help': io.stdout.write(LIST_USAGE); return;
      case '--json': asJson = true; break;
      default:
        if (a.startsWith('-')) throw new CliError(`Unknown option ${a} for list. Run asciify-engine list --help.`);
        if (categoryRaw) throw new CliError(`Unexpected extra argument "${a}" for list.`);
        categoryRaw = a;
    }
  }

  const catalog = buildCatalogData();

  if (!categoryRaw) {
    if (asJson) {
      const payload = {
        counts: {
          presets: catalog.presets.length,
          palettes: {
            unified: catalog.palettes.unified.length,
            shader: catalog.palettes.shader.length,
            studio: catalog.palettes.studio.length,
            unique: catalog.palettes.all.length,
          },
          charsets: catalog.charsets.length,
          finishes: catalog.finishes.length,
          dithers: catalog.dithers.length,
          ditherPatterns: catalog.ditherPatterns.length,
          marks: catalog.marks.length,
          fonts: catalog.fonts.length,
          shapes: catalog.shapes.length,
        },
        ...catalog,
      };
      io.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
      return;
    }
    const s = io.outStyle;
    const lines = [
      `${s.bold(`PRESETS (${catalog.presets.length})`)}`,
      `  ${catalog.presets.map(p => p.id).join(', ')}`,
      '',
      `${s.bold(`PALETTES (${catalog.palettes.all.length} unique: ${catalog.palettes.unified.length} unified, ${catalog.palettes.shader.length} shader, ${catalog.palettes.studio.length} studio)`)}`,
      `  Unified: ${catalog.palettes.unified.map(p => p.id).join(', ')}`,
      `  Shader:  ${catalog.palettes.shader.map(p => p.id).join(', ')}`,
      `  Studio:  ${catalog.palettes.studio.map(p => p.id).join(', ')}`,
      '',
      `${s.bold(`CHARSETS (${catalog.charsets.length})`)}`,
      `  ${catalog.charsets.map(c => c.id).join(', ')}`,
      '',
      `${s.bold(`FINISHES (${catalog.finishes.length})`)}`,
      `  ${catalog.finishes.join(', ')}`,
      '',
      `${s.bold(`DITHERS (${catalog.dithers.length} OKLab engines + ${catalog.ditherPatterns.length} SVG patterns)`)}`,
      `  Engines:  ${catalog.dithers.join(', ')}`,
      `  Patterns: ${catalog.ditherPatterns.join(', ')}`,
      '',
      `${s.bold(`MARKS (${catalog.marks.length})`)}`,
      `  ${catalog.marks.join(', ')}`,
      '',
      `${s.bold(`FONTS (${catalog.fonts.length})`)}`,
      `  ${catalog.fonts.join(', ')}`,
      '',
      `${s.bold(`SHAPES (${catalog.shapes.length})`)}`,
      `  ${catalog.shapes.join(', ')} (alias: donut -> torus)`,
      '',
    ];
    io.stdout.write(lines.join('\n'));
    return;
  }

  const category = LIST_ALIASES[categoryRaw.trim().toLowerCase()];
  if (!category) {
    throw new CliError(`Unknown list category "${categoryRaw}". Choose one of: ${LIST_CATEGORIES.join(', ')}.`);
  }

  if (asJson) {
    let payload: unknown;
    switch (category) {
      case 'presets':
        payload = { category, count: catalog.presets.length, items: catalog.presets };
        break;
      case 'palettes':
        payload = {
          category,
          count: catalog.palettes.all.length,
          counts: {
            unified: catalog.palettes.unified.length,
            shader: catalog.palettes.shader.length,
            studio: catalog.palettes.studio.length,
            unique: catalog.palettes.all.length,
          },
          unified: catalog.palettes.unified,
          shader: catalog.palettes.shader,
          studio: catalog.palettes.studio,
          items: catalog.palettes.all,
        };
        break;
      case 'charsets':
        payload = { category, count: catalog.charsets.length, items: catalog.charsets };
        break;
      case 'finishes':
        payload = { category, count: catalog.finishes.length, items: catalog.finishes };
        break;
      case 'dithers':
        payload = { category, count: catalog.dithers.length, items: catalog.dithers, patterns: catalog.ditherPatterns };
        break;
      case 'marks':
        payload = { category, count: catalog.marks.length, items: catalog.marks };
        break;
      case 'fonts':
        payload = { category, count: catalog.fonts.length, items: catalog.fonts };
        break;
      case 'shapes':
        payload = { category, count: catalog.shapes.length, items: catalog.shapes, aliases: { donut: 'torus' } };
        break;
    }
    io.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }

  const s = io.outStyle;
  switch (category) {
    case 'presets': {
      io.stdout.write(`${s.bold(`Background presets (${catalog.presets.length})`)}\n`);
      for (const p of catalog.presets) {
        io.stdout.write(`  ${p.id.padEnd(15)} ${s.dim(`[${p.group}]`.padEnd(12))} ${p.summary}\n`);
      }
      break;
    }
    case 'palettes': {
      io.stdout.write(`${s.bold(`Unified palettes (${catalog.palettes.unified.length})`)}\n`);
      for (const p of catalog.palettes.unified) io.stdout.write(`  ${p.id.padEnd(18)} ${p.stops.join(' ')}\n`);
      io.stdout.write(`\n${s.bold(`Shader palettes (${catalog.palettes.shader.length})`)}\n`);
      for (const p of catalog.palettes.shader) io.stdout.write(`  ${p.id.padEnd(18)} ${p.stops.join(' ')}\n`);
      io.stdout.write(`\n${s.bold(`Studio palettes (${catalog.palettes.studio.length})`)}\n`);
      for (const p of catalog.palettes.studio) io.stdout.write(`  ${p.id.padEnd(18)} ${p.stops.length ? p.stops.join(' ') : '(source colors)'}\n`);
      break;
    }
    case 'charsets': {
      io.stdout.write(`${s.bold(`Character sets (${catalog.charsets.length})`)}\n`);
      for (const c of catalog.charsets) {
        io.stdout.write(`  ${c.id.padEnd(13)} ${c.label.padEnd(26)} ${JSON.stringify(c.chars)}\n`);
      }
      break;
    }
    case 'finishes': {
      io.stdout.write(`${s.bold(`Surface finishes (${catalog.finishes.length})`)}\n`);
      for (const f of catalog.finishes) io.stdout.write(`  ${f}\n`);
      break;
    }
    case 'dithers': {
      io.stdout.write(`${s.bold(`OKLab dither engines (${catalog.dithers.length})`)}\n`);
      for (const d of catalog.dithers) io.stdout.write(`  ${d}\n`);
      io.stdout.write(`\n${s.bold(`Zero-WebGL SVG pattern kinds (${catalog.ditherPatterns.length})`)}\n`);
      for (const p of catalog.ditherPatterns) io.stdout.write(`  ${p}\n`);
      break;
    }
    case 'marks': {
      io.stdout.write(`${s.bold(`GPU cell marks (${catalog.marks.length})`)}\n`);
      for (const m of catalog.marks) io.stdout.write(`  ${m}\n`);
      break;
    }
    case 'fonts': {
      io.stdout.write(`${s.bold(`FIGlet banner fonts (${catalog.fonts.length})`)}\n`);
      for (const f of catalog.fonts) io.stdout.write(`  ${f}\n`);
      break;
    }
    case 'shapes': {
      io.stdout.write(`${s.bold(`Built-in 3D shapes (${catalog.shapes.length})`)}\n`);
      for (const sh of catalog.shapes) io.stdout.write(`  ${sh}\n`);
      io.stdout.write(`  ${s.dim('Alias: donut -> torus')}\n`);
      break;
    }
  }
}

function probeBinary(cmd: string): { installed: boolean; version: string | null } {
  try {
    const res = spawnSync(cmd, ['-version'], { encoding: 'utf8', timeout: 5000 });
    if (res.status !== 0) return { installed: false, version: null };
    const first = (res.stdout || res.stderr || '').split(/\r?\n/, 1)[0]?.trim() || null;
    return { installed: true, version: first };
  } catch {
    return { installed: false, version: null };
  }
}

async function probeSharp(): Promise<{ installed: boolean; version: string | null }> {
  try {
    // Indirect module specifier preserves the zero-dependency bundle check in tsup.config.ts.
    const pkg = 'sharp';
    const mod = (await import(/* @vite-ignore */ pkg)) as { default?: { versions?: { sharp?: string } } };
    const ver = mod?.default?.versions?.sharp ?? null;
    return { installed: true, version: ver };
  } catch {
    return { installed: false, version: null };
  }
}

export async function runDoctorCommand(rawArgs: string[], version: string, rawIo?: CliIo): Promise<number> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  let asJson = false;

  while (args.length) {
    const a = args.shift()!;
    switch (a) {
      case '-h': case '--help': io.stdout.write(DOCTOR_USAGE); return 0;
      case '--json': asJson = true; break;
      default:
        throw new CliError(`Unknown option ${a} for doctor. Run asciify-engine doctor --help.`);
    }
  }

  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const nodeOk = Number.isFinite(nodeMajor) && nodeMajor >= 18;
  const ffmpeg = probeBinary('ffmpeg');
  const ffprobe = probeBinary('ffprobe');
  const sharp = await probeSharp();

  const colorDepth = terminalColors(io.stdout as NodeJS.WriteStream);
  const termSize = terminalSize(io.stdout as NodeJS.WriteStream);
  const theme = terminalIsLight() ? 'light' : 'dark';

  const docs = createDiskDocsProvider();
  const skillTopics = await docs.listTopics().catch(() => [] as string[]);
  const skillAvailable = skillTopics.length > 0 && (await docs.readTopic('skill').catch(() => null)) !== null;

  const report = {
    ok: nodeOk && skillAvailable,
    version,
    checks: {
      node: {
        ok: nodeOk,
        version: process.version,
        required: '>=18.0.0',
      },
      ffmpeg: {
        ok: ffmpeg.installed,
        optional: true,
        version: ffmpeg.version,
        hint: ffmpeg.installed ? null : 'Install ffmpeg for MP4/WebM video decoding, encoding, and --webcam.',
      },
      ffprobe: {
        ok: ffprobe.installed,
        optional: true,
        version: ffprobe.version,
        hint: ffprobe.installed ? null : 'Install ffprobe (bundled with ffmpeg) for video metadata probing.',
      },
      sharp: {
        ok: sharp.installed,
        optional: true,
        version: sharp.version,
        hint: sharp.installed ? null : 'Optional: npm i sharp for WebP, AVIF, HEIF, TIFF, and SVG image decoding.',
      },
      terminal: {
        ok: true,
        isTTY: Boolean(io.stdout.isTTY),
        columns: termSize.columns,
        rows: termSize.rows,
        colorDepth,
        theme,
        colorterm: process.env.COLORTERM ?? null,
        term: process.env.TERM ?? null,
        colorfgbg: process.env.COLORFGBG ?? null,
        noColor: Boolean(process.env.NO_COLOR),
      },
      mcp: {
        ok: skillAvailable,
        ready: true,
        tools: 16,
        skillTopics: skillTopics.length,
        stdioCommand: 'npx -y asciify-engine mcp',
        remoteUrl: 'https://asciify.org/mcp',
      },
    },
  };

  if (asJson) {
    io.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return report.ok ? 0 : 1;
  }

  const s = io.outStyle;
  const mark = (ok: boolean, optional = false) => (ok ? '✓' : optional ? '○' : '✗');
  const lines = [
    `${s.bold(`asciify-engine ${version}`)}  environment diagnostics`,
    '',
    `  ${mark(report.checks.node.ok)} Node.js     ${report.checks.node.version} (requires >=18.0.0)`,
    `  ${mark(report.checks.ffmpeg.ok, true)} ffmpeg      ${ffmpeg.installed ? (ffmpeg.version ?? 'installed') : 'not found (optional: needed for video/webcam)'}`,
    `  ${mark(report.checks.ffprobe.ok, true)} ffprobe     ${ffprobe.installed ? (ffprobe.version ?? 'installed') : 'not found (optional: bundled with ffmpeg)'}`,
    `  ${mark(report.checks.sharp.ok, true)} sharp       ${sharp.installed ? (sharp.version ?? 'installed') : 'not installed (optional: WebP/AVIF/TIFF/SVG)'}`,
    `  ${mark(true)} Terminal    ${termSize.columns}×${termSize.rows} · tty=${report.checks.terminal.isTTY} · color=${String(colorDepth)} · theme=${theme}`,
    `  ${mark(report.checks.mcp.ok)} MCP server  ready (16 stdio tools · ${skillTopics.length} skill topics · https://asciify.org/mcp)`,
    '',
  ];
  io.stdout.write(lines.join('\n'));
  return report.ok ? 0 : 1;
}

export async function runValidateCommand(rawArgs: string[], rawIo?: CliIo): Promise<number> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  let input: string | null = null;
  let asJson = false;

  while (args.length) {
    const a = args.shift()!;
    switch (a) {
      case '-h': case '--help': io.stdout.write(VALIDATE_USAGE); return 0;
      case '--json': asJson = true; break;
      case '-':
        if (input) throw new CliError('Pass a single file or - to `validate`.');
        input = '-';
        break;
      default:
        if (a.startsWith('-') && a.length > 1) throw new CliError(`Unknown option ${a} for validate. Run asciify-engine validate --help.`);
        if (input) throw new CliError(`Unexpected extra argument "${a}" for validate.`);
        input = a;
    }
  }

  const target = input ?? (!io.stdin.isTTY ? '-' : null);
  if (!target) {
    throw new CliError('Usage: asciify-engine validate <config.json|-> [--json]');
  }

  let raw: string;
  if (target === '-') {
    raw = await readStreamText(io.stdin);
  } else {
    const full = resolve(io.cwd, target);
    if (!existsSync(full)) throw new CliError(`No such file: ${target}`);
    raw = await readFile(full, 'utf8');
  }

  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new CliError('Validation input is empty.');

  let payload: Json;
  const isJsonFile = target !== '-' && extname(target).toLowerCase() === '.json';
  if (isJsonFile || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      if (isJsonFile) {
        throw new CliError(`Invalid JSON in ${target}: ${(err as Error).message}`);
      }
      parsed = null;
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      if ('config' in obj || 'code' in obj) {
        payload = obj;
      } else {
        payload = { config: obj };
      }
    } else if (isJsonFile) {
      throw new CliError(`Expected a JSON object in ${target}.`);
    } else {
      payload = { code: raw };
    }
  } else {
    payload = { code: raw };
  }

  const result = validateAsciify(payload);
  if (asJson) {
    io.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.valid ? 0 : 1;
  }

  const s = io.outStyle;
  io.stdout.write(`${result.valid ? s.bold('✓ Valid') : s.alert('✗ Invalid')} Asciify configuration\n`);
  if (result.errors.length) {
    io.stdout.write(`\nErrors (${result.errors.length}):\n`);
    for (const e of result.errors) io.stdout.write(`  - ${e}\n`);
  }
  if (result.warnings.length) {
    io.stdout.write(`\nWarnings (${result.warnings.length}):\n`);
    for (const w of result.warnings) io.stdout.write(`  - ${w}\n`);
  }
  if (result.suggestions.length) {
    io.stdout.write(`\nSuggestions (${result.suggestions.length}):\n`);
    for (const sug of result.suggestions) io.stdout.write(`  - ${sug}\n`);
  }
  return result.valid ? 0 : 1;
}

const INIT_CLIENTS = ['cursor', 'vscode', 'claude', 'codex', 'shadcn'] as const;
type InitClient = (typeof INIT_CLIENTS)[number];

interface DetectedFrameworkInfo {
  framework: string;
  detected: string[];
  entryPoint: string;
  hasPackageJson: boolean;
  hasAsciifyEngine: boolean;
}

async function detectProjectFramework(cwd: string): Promise<DetectedFrameworkInfo> {
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(pkgPath)) {
    return {
      framework: 'vanilla',
      detected: [],
      entryPoint: 'asciify-engine/backgrounds',
      hasPackageJson: false,
      hasAsciifyEngine: false,
    };
  }
  let pkg: Record<string, unknown> = {};
  try {
    pkg = JSON.parse(await readFile(pkgPath, 'utf8')) as Record<string, unknown>;
  } catch {
    return {
      framework: 'vanilla',
      detected: [],
      entryPoint: 'asciify-engine/backgrounds',
      hasPackageJson: true,
      hasAsciifyEngine: false,
    };
  }
  const deps: Record<string, unknown> = {
    ...(typeof pkg.dependencies === 'object' && pkg.dependencies ? pkg.dependencies as Record<string, unknown> : {}),
    ...(typeof pkg.devDependencies === 'object' && pkg.devDependencies ? pkg.devDependencies as Record<string, unknown> : {}),
    ...(typeof pkg.peerDependencies === 'object' && pkg.peerDependencies ? pkg.peerDependencies as Record<string, unknown> : {}),
  };
  const has = (name: string) => Object.prototype.hasOwnProperty.call(deps, name);
  const detected: string[] = [];
  if (has('next')) detected.push('next');
  if (has('remotion')) detected.push('remotion');
  if (has('nuxt')) detected.push('nuxt');
  if (has('vue')) detected.push('vue');
  if (has('@sveltejs/kit') || has('svelte')) detected.push('svelte');
  if (has('@angular/core')) detected.push('@angular/core');
  if (has('astro')) detected.push('astro');
  if (has('solid-js')) detected.push('solid-js');
  if (has('react')) detected.push('react');

  let framework = 'vanilla';
  let entryPoint = 'asciify-engine/backgrounds';
  if (has('next')) { framework = 'next'; entryPoint = 'asciify-engine/react'; }
  else if (has('remotion')) { framework = 'remotion'; entryPoint = 'asciify-engine/video'; }
  else if (has('nuxt')) { framework = 'nuxt'; entryPoint = 'asciify-engine/vue'; }
  else if (has('vue')) { framework = 'vue'; entryPoint = 'asciify-engine/vue'; }
  else if (has('@sveltejs/kit') || has('svelte')) { framework = 'svelte'; entryPoint = 'asciify-engine/svelte'; }
  else if (has('@angular/core')) { framework = 'angular'; entryPoint = 'asciify-engine/angular'; }
  else if (has('astro')) { framework = 'astro'; entryPoint = 'asciify-engine/astro'; }
  else if (has('solid-js')) { framework = 'solid-js'; entryPoint = 'asciify-engine/backgrounds'; }
  else if (has('react')) { framework = 'react'; entryPoint = 'asciify-engine/react'; }

  return {
    framework,
    detected,
    entryPoint,
    hasPackageJson: true,
    hasAsciifyEngine: has('asciify-engine'),
  };
}

interface GeneratedConfig {
  client: InitClient;
  path: string;
  format: 'json' | 'toml';
  content: string;
  data?: Record<string, unknown>;
  hint?: string;
}

function buildClientConfig(client: InitClient): GeneratedConfig {
  switch (client) {
    case 'cursor': {
      const data = {
        mcpServers: {
          asciify: {
            command: 'npx',
            args: ['-y', 'asciify-engine', 'mcp'],
          },
        },
      };
      return { client, path: '.cursor/mcp.json', format: 'json', content: `${JSON.stringify(data, null, 2)}\n`, data };
    }
    case 'vscode': {
      const data = {
        servers: {
          asciify: {
            type: 'stdio',
            command: 'npx',
            args: ['-y', 'asciify-engine', 'mcp'],
          },
        },
      };
      return { client, path: '.vscode/mcp.json', format: 'json', content: `${JSON.stringify(data, null, 2)}\n`, data };
    }
    case 'claude': {
      const data = {
        mcpServers: {
          asciify: {
            command: 'npx',
            args: ['-y', 'asciify-engine', 'mcp'],
          },
        },
      };
      return {
        client,
        path: '.mcp.json',
        format: 'json',
        content: `${JSON.stringify(data, null, 2)}\n`,
        data,
        hint: 'Or run: claude mcp add asciify -- npx -y asciify-engine mcp',
      };
    }
    case 'codex': {
      const content = [
        '[mcp_servers.asciify]',
        'command = "npx"',
        'args = ["-y", "asciify-engine", "mcp"]',
        '',
      ].join('\n');
      return { client, path: '.codex/config.toml', format: 'toml', content };
    }
    case 'shadcn': {
      const data = {
        registries: {
          '@asciify': 'https://asciify.org/r/{name}.json',
        },
      };
      return {
        client,
        path: 'components.json',
        format: 'json',
        content: `${JSON.stringify(data, null, 2)}\n`,
        data,
        hint: 'Install any component with: npx shadcn@latest add @asciify/ascii-hero',
      };
    }
  }
}

async function writeMergedConfig(cwd: string, cfg: GeneratedConfig): Promise<{ path: string; action: 'created' | 'updated' | 'unchanged' }> {
  const full = resolve(cwd, cfg.path);
  await mkdir(dirname(full), { recursive: true });

  if (!existsSync(full)) {
    await writeFile(full, cfg.content, 'utf8');
    return { path: cfg.path, action: 'created' };
  }

  const existing = await readFile(full, 'utf8');
  if (cfg.format === 'toml') {
    if (/^\s*\[mcp_servers\.asciify\]/m.test(existing)) {
      return { path: cfg.path, action: 'unchanged' };
    }
    const merged = `${existing.replace(/\s*$/, '')}\n\n${cfg.content}`;
    await writeFile(full, merged, 'utf8');
    return { path: cfg.path, action: 'updated' };
  }

  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(existing);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw new Error('Root JSON value must be an object');
    }
    parsed = obj as Record<string, unknown>;
  } catch (err) {
    throw new CliError(`Cannot merge into existing ${cfg.path}: ${(err as Error).message}`);
  }

  if (cfg.client === 'shadcn') {
    const registries = parsed.registries && typeof parsed.registries === 'object' && !Array.isArray(parsed.registries)
      ? { ...(parsed.registries as Record<string, unknown>) }
      : {};
    registries['@asciify'] = 'https://asciify.org/r/{name}.json';
    parsed.registries = registries;
  } else if (cfg.client === 'vscode') {
    const servers = parsed.servers && typeof parsed.servers === 'object' && !Array.isArray(parsed.servers)
      ? { ...(parsed.servers as Record<string, unknown>) }
      : {};
    servers.asciify = { type: 'stdio', command: 'npx', args: ['-y', 'asciify-engine', 'mcp'] };
    parsed.servers = servers;
  } else {
    const mcpServers = parsed.mcpServers && typeof parsed.mcpServers === 'object' && !Array.isArray(parsed.mcpServers)
      ? { ...(parsed.mcpServers as Record<string, unknown>) }
      : {};
    mcpServers.asciify = { command: 'npx', args: ['-y', 'asciify-engine', 'mcp'] };
    parsed.mcpServers = mcpServers;
  }

  const next = `${JSON.stringify(parsed, null, 2)}\n`;
  if (next === existing) return { path: cfg.path, action: 'unchanged' };
  await writeFile(full, next, 'utf8');
  return { path: cfg.path, action: 'updated' };
}

export async function runInitCommand(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  let clientArg = 'all';
  let apply = false;
  let asJson = false;
  let targetDir = io.cwd;

  while (args.length) {
    let a = args.shift()!;
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(a);
    if (eq) { a = eq[1]; args.unshift(eq[2]); }
    switch (a) {
      case '-h': case '--help': io.stdout.write(INIT_USAGE); return;
      case '--client': {
        const next = args.shift();
        if (!next) throw new CliError('--client needs a value (cursor, vscode, claude, codex, shadcn, or all).');
        clientArg = next.trim().toLowerCase();
        break;
      }
      case '-y': case '--yes': apply = true; break;
      case '--json': asJson = true; break;
      case '--cwd': case '--dir': {
        const next = args.shift();
        if (!next) throw new CliError(`${a} needs a directory path.`);
        targetDir = resolve(io.cwd, next);
        break;
      }
      default:
        throw new CliError(`Unknown option ${a} for init. Run asciify-engine init --help.`);
    }
  }

  const selected: InitClient[] = [];
  const parts = clientArg.split(',').map(p => p.trim()).filter(Boolean);
  if (!parts.length) throw new CliError('--client cannot be empty.');
  for (const part of parts) {
    if (part === 'all') {
      for (const c of INIT_CLIENTS) if (!selected.includes(c)) selected.push(c);
    } else if ((INIT_CLIENTS as readonly string[]).includes(part)) {
      if (!selected.includes(part as InitClient)) selected.push(part as InitClient);
    } else {
      throw new CliError(`Unknown --client "${part}". Choose from: ${INIT_CLIENTS.join(', ')}, all.`);
    }
  }

  const detected = await detectProjectFramework(targetDir);
  const configs = selected.map(buildClientConfig);
  const written: { path: string; action: 'created' | 'updated' | 'unchanged' }[] = [];

  if (apply) {
    for (const cfg of configs) {
      written.push(await writeMergedConfig(targetDir, cfg));
    }
  }

  const payload = {
    framework: detected.framework,
    detectedFrameworks: detected.detected,
    entryPoint: detected.entryPoint,
    hasPackageJson: detected.hasPackageJson,
    hasAsciifyEngine: detected.hasAsciifyEngine,
    installCommand: detected.hasAsciifyEngine ? null : 'npm install asciify-engine',
    remoteMcpUrl: 'https://asciify.org/mcp',
    shadcnRegistry: { '@asciify': 'https://asciify.org/r/{name}.json' },
    clients: selected,
    applied: apply,
    written,
    configs: configs.map(c => ({
      client: c.client,
      path: c.path,
      format: c.format,
      content: c.content,
      ...(c.hint ? { hint: c.hint } : {}),
    })),
  };

  if (asJson) {
    io.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }

  const s = io.outStyle;
  io.stdout.write(`${s.bold('asciify-engine init')}\n`);
  io.stdout.write(`  Framework:   ${detected.framework}${detected.detected.length ? ` (detected: ${detected.detected.join(', ')})` : ''}\n`);
  io.stdout.write(`  Entry point: ${detected.entryPoint}\n`);
  if (!detected.hasAsciifyEngine) {
    io.stdout.write(`  Install:     npm install asciify-engine\n`);
  }
  io.stdout.write(`  Remote MCP:  https://asciify.org/mcp\n\n`);

  for (const cfg of configs) {
    const status = written.find(w => w.path === cfg.path);
    const badge = status ? ` [${status.action}]` : '';
    io.stdout.write(`${s.bold(`${cfg.client} -> ${cfg.path}${badge}`)}\n`);
    io.stdout.write(`${cfg.content}`);
    if (cfg.hint) io.stdout.write(`${s.dim(cfg.hint)}\n`);
    io.stdout.write('\n');
  }

  if (!apply) {
    io.stdout.write(`${s.dim('Dry run only. Pass --yes to write or merge these files automatically.')}\n`);
  }
}
