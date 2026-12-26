import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../cli';
import { decodeImage } from '../decode';
import { FIELD_MARKS, FIELD_SURFACES } from '../field/field-model';
import { BACKGROUND_FRAME_PRESETS, encodePng } from '../headless';
import { SHADER_PALETTES } from '../kit/shader-palettes';
import { MCP_DITHER_ENGINES } from '../mcp';
import { MODEL_SHAPES } from '../model/shapes';
import { CHARACTER_SETS } from '../studio/characters';
import { STUDIO_PALETTES } from '../studio/model';
import { PALETTES } from '../taxonomy';
import { TERMINAL_THEMES } from '../terminal/asciicast';
import { BANNER_FONTS } from './banner';
import { bannerHelpText, bgHelpText, helpText, mcpHelpText } from './help';
import type { CliIo, CliOutputStream } from './io';

const tempDirs: string[] = [];

async function makeTempDir() {
  const dir = await mkdtemp(join(tmpdir(), 'asciify-cli-sub-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length) {
    const d = tempDirs.pop()!;
    await rm(d, { recursive: true, force: true }).catch(() => {});
  }
});

interface CaptureStream extends CliOutputStream {
  readonly text: string;
  readonly bytes: Buffer;
}

function makeOutputStream(options: { isTTY?: boolean; columns?: number; rows?: number } = {}): CaptureStream {
  const chunks: Buffer[] = [];
  return {
    isTTY: options.isTTY ?? false,
    columns: options.columns ?? 80,
    rows: options.rows ?? 24,
    write(chunk: string | Uint8Array) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk));
      return true;
    },
    get bytes() {
      return Buffer.concat(chunks);
    },
    get text() {
      return Buffer.concat(chunks).toString('utf8');
    },
  };
}

function makeInputStream(input?: string | Uint8Array, isTTY = false) {
  const buf = input === undefined
    ? Buffer.alloc(0)
    : typeof input === 'string'
      ? Buffer.from(input, 'utf8')
      : Buffer.from(input);
  const stream = Readable.from(buf.length ? [buf] : []);
  (stream as unknown as { isTTY?: boolean }).isTTY = isTTY;
  return stream;
}

async function execCli(
  argv: string[],
  options: { stdin?: string | Uint8Array; stdinTTY?: boolean; stdoutTTY?: boolean; cwd?: string } = {},
) {
  const stdout = makeOutputStream({ isTTY: options.stdoutTTY ?? false });
  const stderr = makeOutputStream({ isTTY: false });
  const stdin = makeInputStream(options.stdin, options.stdinTTY ?? (options.stdin === undefined));
  const io: CliIo = { stdout, stderr, stdin, cwd: options.cwd ?? process.cwd() };
  const exitCode = await runCli(argv, io);
  return { exitCode, stdout: stdout.text, stdoutBytes: stdout.bytes, stderr: stderr.text };
}

/** Creates a small RGBA gradient PNG for dithering tests. */
function makeGradientPng(width = 24, height = 16): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = Math.round((x / Math.max(1, width - 1)) * 255);
      data[i + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      data[i + 2] = Math.round(((x + y) / Math.max(1, width + height - 2)) * 255);
      data[i + 3] = 255;
    }
  }
  return encodePng([{ data, width, height }], [0], false);
}

describe('CLI subcommands & bug fixes', () => {
  describe('dither subcommand', () => {
    it('generates zero-WebGL SVG, CSS, data-uri, and JSON patterns via `dither pattern`', async () => {
      const svgRes = await execCli([
        'dither', 'pattern', '--kind', 'bayer8', '--ink', '#222222', '--paper', '#fafaf8', '--density', '0.4', '--scale', '3',
      ]);
      expect(svgRes.exitCode, svgRes.stderr).toBe(0);
      expect(svgRes.stdout.trim()).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(svgRes.stdout).toContain('fill="#222222"');
      expect(svgRes.stdout).toContain('fill="#fafaf8"');

      const cssRes = await execCli([
        'dither', 'pattern', '--kind', 'halftone', '--ink', '#111111', '--paper', '#ffffff', '--format', 'css',
      ]);
      expect(cssRes.exitCode, cssRes.stderr).toBe(0);
      expect(cssRes.stdout).toContain('background-image: url("data:image/svg+xml,');
      expect(cssRes.stdout).toContain('background-repeat: repeat;');
      expect(cssRes.stdout).toContain('background-color: #ffffff;');

      const uriRes = await execCli(['dither', 'pattern', '--kind', 'dots', '--format', 'data-uri']);
      expect(uriRes.exitCode, uriRes.stderr).toBe(0);
      expect(uriRes.stdout.trim()).toMatch(/^url\("data:image\/svg\+xml,/);

      const jsonRes = await execCli(['dither', 'pattern', '--kind', 'blue-noise', '--format', 'json']);
      expect(jsonRes.exitCode, jsonRes.stderr).toBe(0);
      const parsed = JSON.parse(jsonRes.stdout);
      expect(parsed.kind).toBe('blue-noise');
      expect(parsed.svg).toContain('<svg ');
      expect(parsed.dataUri).toContain('data:image/svg+xml');
      expect(parsed.css.backgroundRepeat).toBe('repeat');
    });

    it('dithers a PNG with OKLab palette quantization and writes a valid PNG/GIF or TTY ANSI preview', async () => {
      const dir = await makeTempDir();
      const inputPath = join(dir, 'grad.png');
      await writeFile(inputPath, makeGradientPng(24, 16));

      const outPng = join(dir, 'dithered.png');
      const pngRes = await execCli([
        'dither', 'grad.png',
        '--algorithm', 'atkinson',
        '--palette', '#102030,#f0e0d0',
        '--color-space', 'oklab',
        '--amount', '1',
        '--serpentine',
        '--width', '16',
        '-o', 'dithered.png',
      ], { cwd: dir });
      expect(pngRes.exitCode, pngRes.stderr).toBe(0);
      expect(existsSync(outPng)).toBe(true);
      const decoded = decodeImage(await readFile(outPng));
      expect(decoded.width).toBe(16);
      expect(decoded.height).toBe(11);
      // Every output pixel must be quantized strictly to the 2-color custom palette.
      const px = decoded.frames[0].data;
      for (let i = 0; i < px.length; i += 4) {
        const isDark = px[i] === 0x10 && px[i + 1] === 0x20 && px[i + 2] === 0x30;
        const isLight = px[i] === 0xf0 && px[i + 1] === 0xe0 && px[i + 2] === 0xd0;
        expect(isDark || isLight).toBe(true);
      }

      // GIF output via stdin `-`
      const gifRes = await execCli([
        'dither', '-', '--algorithm', 'floyd-steinberg', '--palette', 'gameboy', '-o', 'out.gif',
      ], { cwd: dir, stdin: await readFile(inputPath) });
      expect(gifRes.exitCode, gifRes.stderr).toBe(0);
      const gifBytes = await readFile(join(dir, 'out.gif'));
      expect(gifBytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');

      // TTY ANSI half-block preview when stdout is TTY and no -o is passed
      const ttyRes = await execCli(['dither', 'grad.png', '--algorithm', 'blue-noise', '--palette', 'nord'], {
        cwd: dir,
        stdoutTTY: true,
      });
      expect(ttyRes.exitCode, ttyRes.stderr).toBe(0);
      expect(ttyRes.stdout).toContain('▀');
      expect(ttyRes.stdout).toMatch(/\x1b\[/);

      // Help output
      const helpRes = await execCli(['dither', '--help']);
      expect(helpRes.exitCode).toBe(0);
      expect(helpRes.stdout).toContain('asciify-engine dither pattern');
      expect(helpRes.stdout).toContain('floyd-steinberg');
    });
  });

  describe('diagram subcommand', () => {
    it('supports `diagram fix --json` and preserves top-level `--fix` alias', async () => {
      const broken = '+------+\n| ok    |\n+------+';
      const jsonRes = await execCli(['diagram', 'fix', '-', '--json'], { stdin: broken });
      expect(jsonRes.exitCode, jsonRes.stderr).toBe(0);
      const parsed = JSON.parse(jsonRes.stdout);
      expect(parsed).toMatchObject({
        fixed: '+------+\n| ok   |\n+------+',
        changed: true,
        changes: 1,
      });

      const aliasRes = await execCli(['--fix'], { stdin: broken });
      expect(aliasRes.exitCode, aliasRes.stderr).toBe(0);
      expect(aliasRes.stdout).toBe('+------+\n| ok   |\n+------+\n');
    });

    it('renders `diagram box` with title, border, padding, and width', async () => {
      const res = await execCli([
        'diagram', 'box', 'Hello Asciify', '--title', 'Status', '--border', 'double', '--padding', '1', '--width', '20',
      ]);
      expect(res.exitCode, res.stderr).toBe(0);
      expect(res.stdout).toContain('╔');
      expect(res.stdout).toContain('Status');
      expect(res.stdout).toContain('Hello Asciify');
      expect(res.stdout).toContain('╝');
    });

    it('renders `diagram table` from JSON array-of-objects, array-of-arrays, and CSV/TSV', async () => {
      const jsonObjs = JSON.stringify([
        { Name: 'Alice', Score: 98 },
        { Name: 'Bob', Score: 85 },
      ]);
      const mdRes = await execCli(['diagram', 'table', '-', '--border', 'markdown', '--align', 'center'], { stdin: jsonObjs });
      expect(mdRes.exitCode, mdRes.stderr).toBe(0);
      expect(mdRes.stdout).toContain('| Name');
      expect(mdRes.stdout).toContain(':---');
      expect(mdRes.stdout).toContain('Alice');
      expect(mdRes.stdout).toContain('98');

      const csv = 'Item,Count\n"Apples, Red",12\nPears,4\n';
      const csvRes = await execCli(['diagram', 'table', '-', '--border', 'rounded'], { stdin: csv });
      expect(csvRes.exitCode, csvRes.stderr).toBe(0);
      expect(csvRes.stdout).toContain('╭');
      expect(csvRes.stdout).toContain('Apples, Red');
      expect(csvRes.stdout).toContain('12');

      const tsv = 'ColA\tColB\n1\t2\n';
      const tsvRes = await execCli(['diagram', 'table', '-', '--border', 'ascii'], { stdin: tsv });
      expect(tsvRes.exitCode, tsvRes.stderr).toBe(0);
      expect(tsvRes.stdout).toContain('+------+------+');
    });

    it('renders `diagram tree` from a real directory, indented text, and slash paths', async () => {
      const dir = await makeTempDir();
      await mkdir(join(dir, 'src', 'nested'), { recursive: true });
      await writeFile(join(dir, 'README.md'), '# hi');
      await writeFile(join(dir, 'src', 'index.ts'), 'export {};');
      await writeFile(join(dir, 'src', 'nested', 'deep.ts'), 'export {};');

      const dirTree = await execCli(['diagram', 'tree', dir, '--depth', '1', '--style', 'unicode']);
      expect(dirTree.exitCode, dirTree.stderr).toBe(0);
      expect(dirTree.stdout).toContain('├── src');
      expect(dirTree.stdout).toContain('└── README.md');
      expect(dirTree.stdout).not.toContain('deep.ts');

      const asciiPaths = await execCli(['diagram', 'tree', '-', '--style', 'ascii'], {
        stdin: 'app/src/main.ts\napp/package.json\n',
      });
      expect(asciiPaths.exitCode, asciiPaths.stderr).toBe(0);
      expect(asciiPaths.stdout).toContain('|-- ');
      expect(asciiPaths.stdout).toContain('main.ts');

      const indented = await execCli(['diagram', 'tree', '-'], {
        stdin: 'root\n  childA\n    leaf\n  childB\n',
      });
      expect(indented.exitCode, indented.stderr).toBe(0);
      expect(indented.stdout).toContain('├── childA');
      expect(indented.stdout).toContain('└── leaf');

      const helpRes = await execCli(['diagram', '--help']);
      expect(helpRes.exitCode).toBe(0);
      expect(helpRes.stdout).toContain('fix');
      expect(helpRes.stdout).toContain('box');
      expect(helpRes.stdout).toContain('table');
      expect(helpRes.stdout).toContain('tree');
    });
  });

  describe('banner subcommand', () => {
    it('renders FIGlet text from args or stdin, supports --font, --ink, -o, and --help', async () => {
      const dir = await makeTempDir();
      const res = await execCli(['banner', 'HI', '--font', 'Small']);
      expect(res.exitCode, res.stderr).toBe(0);
      expect(res.stdout.replace(/\s/g, '').length).toBeGreaterThan(10);

      const stdinRes = await execCli(['banner', '-', '--font', 'Small', '--ink', '#ff0000,#0000ff', '-o', 'hi.svg'], {
        cwd: dir,
        stdin: 'GO\n',
      });
      expect(stdinRes.exitCode, stdinRes.stderr).toBe(0);
      const svg = await readFile(join(dir, 'hi.svg'), 'utf8');
      expect(svg).toMatch(/^<svg /);
      expect(svg).toContain('fill="#');

      const helpRes = await execCli(['banner', '--help']);
      expect(helpRes.exitCode).toBe(0);
      expect(helpRes.stdout).toContain('asciify-engine banner');
      expect(helpRes.stdout).toContain('Standard');
    });
  });

  describe('bg subcommand bug fixes', () => {
    it('fixes `--time` sequence bug: `bg shaderArcs --time 1.5 -f raw-rgba` renders 1 frame, NOT 60', async () => {
      const res = await execCli(['bg', 'shaderArcs', '--time', '1.5', '-w', '32', '-H', '18', '-f', 'raw-rgba']);
      expect(res.exitCode, res.stderr).toBe(0);
      expect(res.stdoutBytes.byteLength).toBe(32 * 18 * 4);
    });

    it('prints dedicated `bg --help` listing all 25 presets and 11 finishes', async () => {
      const res = await execCli(['bg', '--help']);
      expect(res.exitCode, res.stderr).toBe(0);
      expect(res.stdout).toContain('asciify-engine bg');
      for (const preset of BACKGROUND_FRAME_PRESETS) {
        expect(res.stdout, `missing preset ${preset}`).toContain(preset);
      }
      for (const finish of FIELD_SURFACES) {
        expect(res.stdout, `missing finish ${finish}`).toContain(finish);
      }
      expect(res.stdout).toContain('--mark');
      expect(res.stdout).toContain('--glyph-order');
      expect(res.stdout).toContain('--texture');
      expect(res.stdout).toContain('--dither-color-space');
      expect(res.stdout).toContain('--cell-size');
    });

    it('passes --mark, --glyph-order, --texture, --dither-color-space, and --cell-size through to renderBackgroundFrame', async () => {
      const dotRes = await execCli([
        'bg', 'shaderArcs', '--finish', 'plain', '--mark', 'dot', '--cols', '20', '--rows', '8', '--time', '0.5', '-f', 'text',
      ]);
      expect(dotRes.exitCode, dotRes.stderr).toBe(0);
      expect([...dotRes.stdout.replace(/\n/g, '')].every(ch => ' ·∙•●'.includes(ch))).toBe(true);

      const textOrderRes = await execCli([
        'bg', 'wordField', '--glyph-order', 'text', '--text', 'XYZ', '--cols', '24', '--rows', '6', '--time', '0.5', '-f', 'text',
      ]);
      expect(textOrderRes.exitCode, textOrderRes.stderr).toBe(0);
      expect(textOrderRes.stdout).toMatch(/[XYZ]/);

      const rampRes = await execCli([
        'bg', 'estuary', '--texture', 'ramp', '--cols', '20', '--rows', '6', '--time', '0.5', '-f', 'text',
      ]);
      expect(rampRes.exitCode, rampRes.stderr).toBe(0);
      expect([...rampRes.stdout.replace(/\n/g, '')].every(ch => ' .:-=+*#'.includes(ch))).toBe(true);

      const cellRes = await execCli([
        'bg', 'shaderArcs', '--dither', 'atkinson', '--dither-color-space', 'luminance', '--cell-size', '12',
        '--time', '1.0', '-w', '48', '-H', '24', '-f', 'raw-rgba',
      ]);
      expect(cellRes.exitCode, cellRes.stderr).toBe(0);
      expect(cellRes.stdoutBytes.byteLength).toBe(48 * 24 * 4);
    });
  });

  describe('mcp --help and --stdio fix', () => {
    it('handles `mcp --help` with dedicated setup instructions and `mcp --stdio` over stdio JSON-RPC', async () => {
      const helpRes = await execCli(['mcp', '--help']);
      expect(helpRes.exitCode, helpRes.stderr).toBe(0);
      expect(helpRes.stdout).toContain('asciify-engine mcp');
      expect(helpRes.stdout).toContain('--stdio');
      expect(helpRes.stdout).toContain('https://asciify.org/mcp');

      const initMsg = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
      }) + '\n';
      const stdioRes = await execCli(['mcp', '--stdio'], { stdin: initMsg });
      expect(stdioRes.exitCode, stdioRes.stderr).toBe(0);
      const reply = JSON.parse(stdioRes.stdout.trim());
      expect(reply.result.serverInfo.name).toBe('asciify-engine');

      const badRes = await execCli(['mcp', '--bogus']);
      expect(badRes.exitCode).toBe(1);
      expect(badRes.stderr).toContain('Unknown option --bogus');
    });
  });

  describe('list, doctor, validate, and init subcommands', () => {
    it('enumerates complete catalogs without truncation via `list --json`', async () => {
      const allRes = await execCli(['list', '--json']);
      expect(allRes.exitCode, allRes.stderr).toBe(0);
      const all = JSON.parse(allRes.stdout);
      expect(all.presets).toHaveLength(BACKGROUND_FRAME_PRESETS.length);
      expect(all.charsets).toHaveLength(Object.keys(CHARACTER_SETS).length);
      expect(all.finishes).toHaveLength(FIELD_SURFACES.length);
      expect(all.dithers).toHaveLength(MCP_DITHER_ENGINES.length);
      expect(all.marks).toHaveLength(FIELD_MARKS.length);
      expect(all.fonts).toHaveLength(BANNER_FONTS.length);
      expect(all.shapes).toHaveLength(MODEL_SHAPES.length);
      expect(all.palettes.unified).toHaveLength(Object.keys(PALETTES).length);
      expect(all.palettes.shader).toHaveLength(Object.keys(SHADER_PALETTES).length);
      expect(all.palettes.studio).toHaveLength(Object.keys(STUDIO_PALETTES).length);

      for (const cat of ['presets', 'palettes', 'charsets', 'finishes', 'dithers', 'marks', 'fonts', 'shapes']) {
        const res = await execCli(['list', cat, '--json']);
        expect(res.exitCode, `${cat}: ${res.stderr}`).toBe(0);
        const data = JSON.parse(res.stdout);
        expect(data.category).toBe(cat);
        expect(data.items.length).toBeGreaterThan(0);
      }
    });

    it('reports Node, ffmpeg/ffprobe, sharp, terminal, and MCP readiness via `doctor --json`', async () => {
      const res = await execCli(['doctor', '--json']);
      expect(res.exitCode, res.stderr).toBe(0);
      const doc = JSON.parse(res.stdout);
      expect(doc.ok).toBe(true);
      expect(doc.checks.node.ok).toBe(true);
      expect(doc.checks.node.version).toBe(process.version);
      expect(typeof doc.checks.ffmpeg.ok).toBe('boolean');
      expect(typeof doc.checks.ffprobe.ok).toBe('boolean');
      expect(typeof doc.checks.sharp.ok).toBe('boolean');
      expect(doc.checks.terminal).toHaveProperty('colorDepth');
      expect(['light', 'dark']).toContain(doc.checks.terminal.theme);
      expect(doc.checks.mcp.ok).toBe(true);
      expect(doc.checks.mcp.tools).toBe(16);
    });

    it('validates config JSON via `validate --json` and exits 0 on valid / 1 on errors', async () => {
      const validCfg = JSON.stringify({ preset: 'shaderArcs', finish: 'hybrid', hover: 'liquid-glass' });
      const okRes = await execCli(['validate', '-', '--json'], { stdin: validCfg });
      expect(okRes.exitCode, okRes.stderr).toBe(0);
      const okJson = JSON.parse(okRes.stdout);
      expect(okJson.valid).toBe(true);
      expect(okJson.errors).toEqual([]);

      const badCfg = JSON.stringify({ preset: 'notARealPreset', finish: 'bogusFinish' });
      const errRes = await execCli(['validate', '-', '--json'], { stdin: badCfg });
      expect(errRes.exitCode).toBe(1);
      const errJson = JSON.parse(errRes.stdout);
      expect(errJson.valid).toBe(false);
      expect(errJson.errors.length).toBeGreaterThanOrEqual(2);
    });

    it('detects project framework and prints/writes MCP + @asciify shadcn configs via `init`', async () => {
      const dir = await makeTempDir();
      await writeFile(join(dir, 'package.json'), JSON.stringify({
        name: 'demo-next-app',
        dependencies: { next: '15.0.0', react: '19.0.0' },
      }));

      // Dry-run JSON mode
      const dryRes = await execCli(['init', '--client', 'all', '--json'], { cwd: dir });
      expect(dryRes.exitCode, dryRes.stderr).toBe(0);
      const dry = JSON.parse(dryRes.stdout);
      expect(dry.framework).toBe('next');
      expect(dry.detectedFrameworks).toContain('next');
      expect(dry.entryPoint).toBe('asciify-engine/react');
      expect(dry.applied).toBe(false);
      expect(dry.written).toEqual([]);
      expect(dry.shadcnRegistry).toEqual({ '@asciify': 'https://asciify.org/r/{name}.json' });
      expect(dry.configs.map((c: { client: string }) => c.client)).toEqual(['cursor', 'vscode', 'claude', 'codex', 'shadcn']);
      expect(existsSync(join(dir, '.cursor/mcp.json'))).toBe(false);

      // Apply mode (`--yes`) writes and preserves existing components.json keys
      await writeFile(join(dir, 'components.json'), JSON.stringify({ style: 'new-york', rsc: true }, null, 2));
      const writeRes = await execCli(['init', '--client', 'cursor,shadcn', '--yes', '--json'], { cwd: dir });
      expect(writeRes.exitCode, writeRes.stderr).toBe(0);
      const applied = JSON.parse(writeRes.stdout);
      expect(applied.applied).toBe(true);
      expect(applied.written).toEqual([
        { path: '.cursor/mcp.json', action: 'created' },
        { path: 'components.json', action: 'updated' },
      ]);
      const cursorCfg = JSON.parse(await readFile(join(dir, '.cursor/mcp.json'), 'utf8'));
      expect(cursorCfg.mcpServers.asciify).toEqual({ command: 'npx', args: ['-y', 'asciify-engine', 'mcp'] });
      const compCfg = JSON.parse(await readFile(join(dir, 'components.json'), 'utf8'));
      expect(compCfg.style).toBe('new-york');
      expect(compCfg.registries['@asciify']).toBe('https://asciify.org/r/{name}.json');

      // Also detects remotion, vue, svelte, angular, astro, solid-js
      for (const [dep, expectedFramework, expectedEntry] of [
        ['remotion', 'remotion', 'asciify-engine/video'],
        ['vue', 'vue', 'asciify-engine/vue'],
        ['nuxt', 'nuxt', 'asciify-engine/vue'],
        ['svelte', 'svelte', 'asciify-engine/svelte'],
        ['@angular/core', 'angular', 'asciify-engine/angular'],
        ['astro', 'astro', 'asciify-engine/astro'],
        ['solid-js', 'solid-js', 'asciify-engine/backgrounds'],
      ] as const) {
        const fwDir = await makeTempDir();
        await writeFile(join(fwDir, 'package.json'), JSON.stringify({ dependencies: { [dep]: '^1.0.0' } }));
        const fwRes = await execCli(['init', '--json'], { cwd: fwDir });
        expect(fwRes.exitCode, fwRes.stderr).toBe(0);
        const fwJson = JSON.parse(fwRes.stdout);
        expect(fwJson.framework).toBe(expectedFramework);
        expect(fwJson.entryPoint).toBe(expectedEntry);
      }

      // Codex TOML write + idempotent merge
      const codexDir = await makeTempDir();
      await writeFile(join(codexDir, 'package.json'), JSON.stringify({ dependencies: { react: '19.0.0' } }));
      const codex1 = await execCli(['init', '--client', 'codex,vscode,claude', '--yes', '--json'], { cwd: codexDir });
      expect(codex1.exitCode, codex1.stderr).toBe(0);
      expect(await readFile(join(codexDir, '.codex/config.toml'), 'utf8')).toContain('[mcp_servers.asciify]');
      expect(JSON.parse(await readFile(join(codexDir, '.vscode/mcp.json'), 'utf8')).servers.asciify.type).toBe('stdio');
      expect(JSON.parse(await readFile(join(codexDir, '.mcp.json'), 'utf8')).mcpServers.asciify.command).toBe('npx');
      const codex2 = await execCli(['init', '--client', 'codex', '--yes', '--json'], { cwd: codexDir });
      expect(JSON.parse(codex2.stdout).written).toEqual([{ path: '.codex/config.toml', action: 'unchanged' }]);
    });

    it('validates config JSON from a file path on disk via `validate <config.json>`', async () => {
      const dir = await makeTempDir();
      const cfgPath = join(dir, 'asciify.json');
      await writeFile(cfgPath, JSON.stringify({ preset: 'topographic', finish: 'ascii', palette: 'nord' }));
      const res = await execCli(['validate', 'asciify.json', '--json'], { cwd: dir });
      expect(res.exitCode, res.stderr).toBe(0);
      expect(JSON.parse(res.stdout).valid).toBe(true);
    });
  });

  describe('.cast asciicast stdin piping & CLI flags', () => {
    it('pipes .cast JSONL over stdin and honors --fps, --title, --font-size, --background, and named TERMINAL_THEMES', async () => {
      const cast = [
        JSON.stringify({ version: 2, width: 32, height: 4, title: 'Header Title' }),
        JSON.stringify([0.0, 'o', '$ \x1b[32mhello\x1b[0m\r\n']),
        JSON.stringify([0.05, 'o', 'step 2\r\n']),
        JSON.stringify([0.3, 'o', 'done\r\n']),
      ].join('\n');

      const svgRes = await execCli([
        '-', '-f', 'svg',
        '--theme', 'dracula',
        '--title', 'Custom Title',
        '--font-size', '18',
        '--background', '#12131a',
        '--fps', '10',
      ], { stdin: cast });
      expect(svgRes.exitCode, svgRes.stderr).toBe(0);
      expect(svgRes.stdout).toContain('<svg ');
      expect(svgRes.stdout).toContain('Custom Title');
      expect(svgRes.stdout).toContain('font-size:18px');
      expect(svgRes.stdout).toContain('fill="#12131a"');
      expect(svgRes.stdout).toContain('done');

      // Named theme via --theme nord (without --background override) uses Nord theme background
      const nordRes = await execCli(['-', '-f', 'svg', '--theme', 'nord'], { stdin: cast });
      expect(nordRes.exitCode, nordRes.stderr).toBe(0);
      expect(nordRes.stdout).toContain(`fill="${TERMINAL_THEMES.nord.background}"`);

      // Named theme via --palette amber also works
      const amberRes = await execCli(['-', '-f', 'svg', '--palette', 'amber'], { stdin: cast });
      expect(amberRes.exitCode, amberRes.stderr).toBe(0);
      expect(amberRes.stdout).toContain(`fill="${TERMINAL_THEMES.amber.background}"`);
    });
  });

  describe('help text accuracy and 80-column formatting', () => {
    it('includes octant in --threshold, lists all subcommands, and stays within 80 columns', () => {
      const plain = { on: false, bold: (t: string) => t, dim: (t: string) => t, alert: (t: string) => t };
      const text = helpText(80, plain);
      expect(text.replace(/\s+/g, ' ')).toContain('braille, half, quad, sextant and octant');
      for (const cmd of ['dither', 'diagram', 'banner', 'list', 'doctor', 'validate', 'init', 'bg', 'mcp']) {
        expect(text, `missing subcommand ${cmd}`).toContain(cmd);
      }
      for (const [label, rendered] of [
        ['help', text],
        ['bg --help', bgHelpText(80, plain)],
        ['mcp --help', mcpHelpText(80, plain)],
        ['banner --help', bannerHelpText(80, plain)],
      ] as const) {
        for (const line of rendered.split('\n')) {
          expect(line.length, `${label} line exceeds 80 cols: "${line}"`).toBeLessThanOrEqual(80);
        }
      }
    });
  });
});
