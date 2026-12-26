import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  renderBackgroundFrame,
  type BackgroundFrameFinish,
  type BackgroundFrameOptions,
} from '../headless/frame-render';
import {
  createMcpHandler,
  MCP_BACKGROUNDS,
  MCP_BANNER_FONTS,
  MCP_DEFAULT_VERSION,
  MCP_DITHER_ENGINES,
  MCP_FINISHES,
  type Json,
  type McpDocsProvider,
  type McpToolDef,
  type McpToolResult,
} from '../mcp';
import { MODEL_SHAPES } from '../model/shapes';
import { CHARACTER_SETS } from '../studio/characters';
import type { DitherAlgorithm } from '../studio/model';

/*
 * `asciify-engine mcp`: the engine as a Model Context Protocol server over stdio, for agents (Claude Code, Cursor, Codex, VS Code, Windsurf, Zed, Antigravity …).
 * Shares the pure v5.6.0 catalog (23 entry points, 21 recipes, Vue/Svelte/Angular/Astro/Web Components codegen), validator, recommender, background & component code generators, zero-WebGL SVG dithers, diagrams, resources, URI templates, and prompts
 * with `https://asciify.org/mcp` via `asciify-engine/mcp`, and layers on local binary media/3D/FIGlet/background-frame tools isolated so nothing printed can corrupt the stdio JSON-RPC stream.
 */

const MODES = ['shape', 'tone', 'braille', 'half', 'quad', 'sextant', 'octant'] as const;
const DITHER_MODES = ['none', 'diffuse', 'ordered', ...MCP_DITHER_ENGINES] as const;
const TEXT_FORMATS = ['text', 'svg', 'html', 'json', 'ansi', 'module'] as const;
const FILE_FORMATS = ['png', 'gif', 'mp4', 'webm'] as const;
const BG_FRAME_FORMATS = ['text', 'svg', 'ansi', 'json', 'png'] as const;

export const MCP_IMAGE_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
  'image/bmp': '.bmp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

const number = (description: string, minimum?: number, maximum?: number) => ({
  type: 'number',
  description,
  ...(minimum !== undefined ? { minimum } : {}),
  ...(maximum !== undefined ? { maximum } : {}),
});

const LOCAL_TOOLS: readonly McpToolDef[] = [
  {
    name: 'asciify_image',
    title: 'Image, GIF, video or 3D model to ASCII art',
    description: 'Converts a picture to ASCII art with asciify-engine: a file path, an http(s) URL, base64 image data, or a built-in 3D shape '
      + `(${MODEL_SHAPES.join(', ')}). Reads PNG, JPEG, WebP, GIF, AVIF, SVG, HEIC/HEIF, video (with ffmpeg) and 3D models (.glb, .gltf, .obj, .stl). `
      + 'Returns the art as text (plain text by default, or SVG, HTML, JSON or a JS splash module), a PNG image, or writes a file '
      + '(PNG, GIF, MP4, WebM, or any format) when `output` is given. Supports shape, tone, braille, half, quad, sextant, and Unicode 16.0 octant modes plus all 19 OKLab dither algorithms.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: `File path, http(s) URL, or a built-in shape: ${MODEL_SHAPES.join(', ')}.` },
        data: { type: 'string', description: 'Base64 image data, instead of `source` (an attachment).' },
        mimeType: { type: 'string', description: 'The type of `data`, such as image/png or image/heic. Default image/png.' },
        columns: number('Characters across. Default 80 for text, 100 for markup.', 4, 400),
        rows: number('Characters down. Default from the picture and the cell shape.', 2, 400),
        mode: {
          type: 'string',
          enum: [...MODES],
          description: 'shape (default): characters by stroke. tone: by brightness along the charset. braille: 2×4 dots a cell. half, quad, sextant: block characters, 2 to 6 pixels a cell. octant: Unicode 16.0 2×4 solid block octants (8 pixels a cell).',
        },
        dither: {
          type: 'string',
          enum: [...DITHER_MODES],
          description: `Dithering mode: none, diffuse, ordered, or any of the ${MCP_DITHER_ENGINES.length} OKLab dither engines (${MCP_DITHER_ENGINES.join(', ')}).`,
        },
        palette: {
          type: 'string',
          description: 'Named palette (SHADER_PALETTES, PALETTES, STUDIO_PALETTES) or comma-separated #hex stops for OKLab dithering.',
        },
        charset: { type: 'string', description: `Characters for shape and tone modes, or a named set (${Object.keys(CHARACTER_SETS).length}): ${Object.keys(CHARACTER_SETS).join(', ')}.` },
        format: { type: 'string', enum: [...TEXT_FORMATS, ...FILE_FORMATS], description: 'text (default), svg, html, json, ansi, module (a JS splash for a CLI), or png, gif, mp4, webm. png comes back as an image without `output`; gif, mp4 and webm need `output`.' },
        output: { type: 'string', description: 'Write to this file instead (its extension picks the format if `format` is not given).' },
        color: { type: 'boolean', description: "Keep the picture's colours (SVG, HTML, PNG, GIF, ANSI)." },
        light: { type: 'boolean', description: 'Art for a light background (dark characters).' },
        invert: { type: 'boolean', description: 'Swap light and dark.' },
        contrast: number('Contrast, 0 to 3. Default 1.', 0, 3),
        brightness: number('Brightness, -1 to 1. Default 0.', -1, 1),
        gamma: number('Tone curve, above 1 opens the shadows. Default 1.', 0.1, 5),
        frame: number('For an animation or video, the frame to take (0 first).', 0),
        frames: number('For an animation or video, how many frames to write (with a file format such as svg, gif or json).', 1, 2000),
        ink: { type: 'string', description: 'A colour for the characters, such as #e8e6e3, or several comma-separated for a gradient.' },
        background: { type: 'string', description: 'Background colour for svg, html, png, gif and video, or transparent.' },
        yaw: number('3D camera horizontal rotation angle in degrees.'),
        pitch: number('3D camera vertical tilt angle in degrees (-90 to 90).', -90, 90),
        zoom: number('3D camera zoom factor (0.05 to 20). Default 1.', 0.05, 20),
        fov: number('3D camera vertical field of view in degrees (0 to 150).', 0, 150),
        up: { type: 'string', enum: ['y', 'z'], description: '3D model up axis: y or z.' },
        shade: { type: 'string', enum: ['lit', 'toon', 'normals', 'depth'], description: '3D model shading mode: lit (default), toon, normals, or depth.' },
        paint: { type: 'string', description: 'Solid #hex colour applied across the entire 3D model.' },
        outline: number('3D silhouette and crease outline strength (0 to 1). Default 0.65.', 0, 1),
        spin: number('3D rotation speed in degrees/sec for animated turns (-720 to 720).', -720, 720),
      },
    },
  },
  {
    name: 'asciify_text',
    title: 'Text banner',
    description: `Draws text as a large ASCII banner in a FIGlet font: ${MCP_BANNER_FONTS.join(', ')}. Returns text, SVG, HTML, PNG, or writes a file.`,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        text: { type: 'string', description: 'The words to draw.' },
        font: { type: 'string', enum: [...MCP_BANNER_FONTS], description: 'Default Standard.' },
        width: number('Wrap at this many columns. Default 100.', 20, 400),
        format: { type: 'string', enum: ['text', 'svg', 'html', 'png', 'module'], description: 'Default text.' },
        output: { type: 'string', description: 'Write to this file instead.' },
        ink: { type: 'string', description: 'A colour, or several comma-separated for a gradient across the banner (svg, html, png).' },
        darkInk: { type: 'string', description: 'Ink colour in dark mode (prefers-color-scheme: dark) for SVG and HTML.' },
        background: { type: 'string', description: 'Background colour for svg, html, or png (hex such as #08090c, or transparent).' },
        fontSize: number('Font size in px for SVG/HTML and cell height for PNG (1 to 400).', 1, 400),
        light: { type: 'boolean', description: 'Dark characters on a light ground.' },
        title: { type: 'string', description: 'Accessible title for SVG or HTML output.' },
      },
    },
  },
  {
    name: 'asciify_background_frame',
    title: 'Render deterministic background frame (pure Node)',
    description: `Deterministically renders a single frame of any of the ${MCP_BACKGROUNDS.length} curated Asciify backgrounds in pure Node.js (zero DOM, zero WebGL) with all ${MCP_FINISHES.length} finishes and all ${MCP_DITHER_ENGINES.length} OKLab dither engines. Returns text, SVG, ANSI, JSON grid, PNG image content, or writes directly to \`output\`. Ideal for Remotion / Hyperframes previews and CLI pipelines.`,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      required: ['preset'],
      properties: {
        preset: { type: 'string', description: `One of the ${MCP_BACKGROUNDS.length} presets: ${MCP_BACKGROUNDS.map(b => b.id).join(', ')}.` },
        format: { type: 'string', enum: [...BG_FRAME_FORMATS], description: 'Output format: text (default), svg, ansi, json, or png (returns an image block unless `output` is given).' },
        finish: { type: 'string', enum: [...MCP_FINISHES], description: `Visual finish: ${MCP_FINISHES.join(', ')}.` },
        palette: { type: 'string', description: 'Named palette (SHADER_PALETTES, PALETTES, STUDIO_PALETTES), single #hex, or comma-separated #hex stops.' },
        charset: { type: 'string', description: `Named character set (${Object.keys(CHARACTER_SETS).join(', ')}) or custom string.` },
        text: { type: 'string', description: 'Word or phrase rendered by `wordField` (and `glyphOrder: "text"`).' },
        mark: { type: 'string', enum: ['glyph', 'dot'], description: 'Cell mark: "glyph" (characters) or "dot" (halftone dots).' },
        glyphOrder: { type: 'string', enum: ['tone', 'text', 'scatter'], description: 'Character ordering: "tone" (brightness ramp), "text" (sequential words), or "scatter" (lit letters).' },
        texture: { type: 'string', enum: ['ramp', 'letters'], description: 'Texture style for simulations: "letters" or "ramp".' },
        contrast: number('Optional contrast override (0–4).', 0, 4),
        brightness: number('Optional brightness override (-1–1).', -1, 1),
        gamma: number('Optional gamma override (0.2–5).', 0.2, 5),
        cellAspect: number('Cell height/width ratio (2 for monospace, 1 for wide CJK/Kanji).', 0.2, 5),
        frame: number('Deterministic frame index (paired with `fps`). Default 0.', 0),
        fps: number('Frame rate in FPS for `frame / fps`. Default 30.', 0.1, 240),
        time: number('Explicit simulation timestamp in seconds (overrides `frame / fps`).', 0),
        seed: number('Deterministic seed number. Default 1.'),
        speed: number('Animation speed multiplier (0–5).', 0, 5),
        width: number('Pixel width for PNG output. Default 320.', 16, 4096),
        height: number('Pixel height for PNG output. Default 180.', 16, 4096),
        cols: number('Character columns for text/svg/ansi/json output. Default 80.', 4, 400),
        rows: number('Character rows for text/svg/ansi/json output. Default 30.', 2, 400),
        dither: { type: 'boolean', description: 'Enable dithering (uses `ditherAlgorithm` if set).' },
        ditherAlgorithm: { type: 'string', enum: ['none', ...MCP_DITHER_ENGINES], description: `Optional OKLab Studio dither engine (${MCP_DITHER_ENGINES.join(', ')}).` },
        ditherColorSpace: { type: 'string', enum: ['oklab', 'rgb', 'luminance'], description: 'Color space for dithering. Default "oklab".' },
        background: { type: 'string', description: 'Background hex color (e.g. "#08090c").' },
        output: { type: 'string', description: 'Optional file path to write the rendered frame (.png, .svg, .txt, .ans, .json).' },
      },
    },
  },
];

/** Prevents a `source` string starting with `-` from being parsed as a CLI option flag. */
export function sanitizeCliSource(raw: string): string | null {
  const s = raw.trim();
  if (!s || s === '-') return null;
  if (/^https?:\/\//i.test(s) || (MODEL_SHAPES as readonly string[]).includes(s)) return s;
  if (s.startsWith('-')) return resolve(s);
  return s;
}

/** The skill folder that ships in the package. */
const skillFolder = () => fileURLToPath(new URL('../../skills/asciify-engine/', import.meta.url));
const fallbackSkillFolder = () => fileURLToPath(new URL('../skills/asciify-engine/', import.meta.url));

async function resolveSkillDir(): Promise<string> {
  const a = skillFolder();
  if (await stat(join(a, 'SKILL.md')).catch(() => null)) return a;
  return fallbackSkillFolder();
}

export function createDiskDocsProvider(): McpDocsProvider {
  return {
    async listTopics() {
      const folder = await resolveSkillDir();
      const references = await readdir(join(folder, 'references')).catch(() => [] as string[]);
      return ['skill', ...references.filter(name => name.endsWith('.md')).map(name => name.slice(0, -3)).sort()];
    },
    async readTopic(topic: string) {
      const folder = await resolveSkillDir();
      const file = topic === 'skill' ? join(folder, 'SKILL.md') : join(folder, 'references', `${topic}.md`);
      if (!(await stat(file).catch(() => null))) return null;
      return readFile(file, 'utf8');
    },
  };
}

/** Resolves the built CLI entry point relative to `import.meta.url`, falling back to `process.argv[1]`. */
export async function resolveCliScriptPath(): Promise<string> {
  const candidates = [
    new URL('./cli.js', import.meta.url),
    new URL('../cli.js', import.meta.url),
    new URL('../../dist/cli.js', import.meta.url),
    new URL('../cli.ts', import.meta.url),
    new URL('./cli.ts', import.meta.url),
  ];
  for (const url of candidates) {
    try {
      const filePath = fileURLToPath(url);
      if (await stat(filePath).catch(() => null)) return filePath;
    } catch {
      // Ignore non-file module URLs and try next candidate.
    }
  }
  return process.argv[1] ?? '';
}

async function run(args: string[], timeout = 180_000): Promise<{ stdout: Buffer; stderr: string; code: number }> {
  const cliScript = await resolveCliScriptPath();
  return new Promise(resolvePromise => {
    execFile(
      process.execPath,
      [cliScript, ...args],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } },
      (error, stdout, stderr) =>
        resolvePromise({ stdout: stdout ?? Buffer.alloc(0), stderr: String(stderr ?? '').trim(), code: error ? (typeof error.code === 'number' ? error.code : 1) : 0 }),
    );
  });
}

const text = (value: string, structuredContent?: Record<string, unknown>): McpToolResult => ({
  content: [{ type: 'text', text: value }],
  ...(structuredContent ? { structuredContent } : {}),
});
const failure = (value: string): McpToolResult => ({ content: [{ type: 'text', text: value }], isError: true });
const cleanError = (stderr: string) => stderr.split('\n').filter(Boolean).map(line => line.replace(/^asciify-engine: /, '')).join('\n') || 'asciify-engine failed.';

function flags(input: Json, names: Record<string, string>) {
  const out: string[] = [];
  for (const [key, flag] of Object.entries(names)) {
    const value = input[key];
    if (value === undefined || value === null || value === '') continue;
    if (typeof value === 'boolean') { if (value) out.push(flag); continue; }
    out.push(flag, String(value));
  }
  return out;
}

/** Builds the CLI argument vector for `asciify_image` (exported for unit tests). */
export function buildImageCliArgs(source: string, input: Json): string[] {
  const format = typeof input.format === 'string' ? input.format : null;
  const output = typeof input.output === 'string' && input.output ? input.output : null;
  const args = [source, ...flags(input, {
    columns: '-w', rows: '-H', mode: '--mode', dither: '--dither', palette: '--palette', charset: '-c', color: '--color', light: '--light', invert: '--invert',
    contrast: '--contrast', brightness: '--brightness', gamma: '--gamma', frame: '--frame', frames: '--frames', ink: '--ink', background: '--background',
    yaw: '--yaw', pitch: '--pitch', zoom: '--zoom', fov: '--fov', up: '--up', shade: '--shade', paint: '--paint', outline: '--outline', spin: '--spin',
  })];
  if (input.color === false) args.push('--no-color');
  if (format) args.push('--format', format);
  const hasFrames = typeof input.frames === 'number' && Number.isFinite(input.frames) && input.frames > 0;
  if (output) args.push('-o', output);
  else if ((!format || format === 'text') && !hasFrames) args.push('--still');
  return args;
}

/** Builds the CLI argument vector for `asciify_text` (exported for unit tests). */
export function buildTextCliArgs(input: Json): string[] {
  const format = typeof input.format === 'string' ? input.format : null;
  const output = typeof input.output === 'string' && input.output ? input.output : null;
  const args = ['--text', String(input.text ?? ''), ...flags(input, {
    font: '--font', width: '-w', ink: '--ink', darkInk: '--dark-ink',
    background: '--background', fontSize: '--font-size', light: '--light', title: '--title',
  })];
  if (input.light === false) args.push('--dark');
  if (format) args.push('--format', format);
  if (output) args.push('-o', output);
  return args;
}

async function imageTool(input: Json): Promise<McpToolResult> {
  let dir: string | null = null;
  try {
    let source = typeof input.source === 'string' ? (sanitizeCliSource(input.source) ?? '') : '';
    if (typeof input.data === 'string' && input.data) {
      const type = typeof input.mimeType === 'string' ? input.mimeType.toLowerCase() : 'image/png';
      dir = await mkdtemp(join(tmpdir(), 'asciify-mcp-'));
      source = join(dir, `input${MCP_IMAGE_TYPES[type] ?? '.png'}`);
      await writeFile(source, Buffer.from(input.data.replace(/^data:[^,]*,/, ''), 'base64'));
    }
    if (!source) return failure('Give `source` (a file path, URL or built-in shape) or `data` (base64 image).');
    const format = typeof input.format === 'string' ? input.format : null;
    const output = typeof input.output === 'string' && input.output ? input.output : null;
    if (!output && format && (format === 'gif' || format === 'mp4' || format === 'webm')) return failure(`A ${format.toUpperCase()} needs \`output\`, a file path to write it to.`);
    const args = buildImageCliArgs(source, input);
    const { stdout, stderr, code } = await run(args);
    if (code) return failure(cleanError(stderr));
    if (output) return text(`${cleanError(stderr).replace(/^Wrote\s*/i, 'Wrote ')}`.trim() || `Wrote ${output}.`);
    if (format === 'png') return { content: [{ type: 'image', data: stdout.toString('base64'), mimeType: 'image/png' }] };
    return text(stdout.toString('utf8'));
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function textTool(input: Json): Promise<McpToolResult> {
  if (typeof input.text !== 'string' || !input.text.trim()) return failure('Give `text`, the words to draw.');
  const format = typeof input.format === 'string' ? input.format : null;
  const output = typeof input.output === 'string' && input.output ? input.output : null;
  const args = buildTextCliArgs(input);
  const { stdout, stderr, code } = await run(args, 60_000);
  if (code) return failure(cleanError(stderr));
  if (output) return text(cleanError(stderr) || `Wrote ${output}.`);
  if (format === 'png') return { content: [{ type: 'image', data: stdout.toString('base64'), mimeType: 'image/png' }] };
  return text(stdout.toString('utf8'));
}

function inferBgFrameFormat(output: string | null, explicit: (typeof BG_FRAME_FORMATS)[number] | null): (typeof BG_FRAME_FORMATS)[number] {
  if (explicit) return explicit;
  if (output) {
    const ext = extname(output).toLowerCase();
    if (ext === '.png') return 'png';
    if (ext === '.svg') return 'svg';
    if (ext === '.ans' || ext === '.ansi') return 'ansi';
    if (ext === '.json') return 'json';
  }
  return 'text';
}

const BG_FRAME_MARKS = ['glyph', 'dot'] as const;
const BG_FRAME_GLYPH_ORDERS = ['tone', 'text', 'scatter'] as const;
const BG_FRAME_TEXTURES = ['ramp', 'letters'] as const;

async function backgroundFrameTool(input: Json): Promise<McpToolResult> {
  const preset = typeof input.preset === 'string' ? input.preset.trim() : '';
  if (!preset) return failure(`Give \`preset\`, one of the ${MCP_BACKGROUNDS.length} background IDs (e.g. "shaderArcs", "topographic", "fluid").`);

  let explicitFormat: (typeof BG_FRAME_FORMATS)[number] | null = null;
  if (input.format !== undefined && input.format !== null && input.format !== '') {
    if (typeof input.format !== 'string') {
      return failure(`Invalid \`format\`. Supported formats: ${BG_FRAME_FORMATS.join(', ')}.`);
    }
    const norm = input.format.trim().toLowerCase();
    if (!(BG_FRAME_FORMATS as readonly string[]).includes(norm)) {
      return failure(`Unsupported \`format\` "${input.format}". Supported formats: ${BG_FRAME_FORMATS.join(', ')}.`);
    }
    explicitFormat = norm as (typeof BG_FRAME_FORMATS)[number];
  }

  if (input.mark !== undefined && (typeof input.mark !== 'string' || !(BG_FRAME_MARKS as readonly string[]).includes(input.mark))) {
    return failure(`Unsupported \`mark\` ${JSON.stringify(input.mark)}. Supported marks: ${BG_FRAME_MARKS.join(', ')}.`);
  }
  if (input.glyphOrder !== undefined && (typeof input.glyphOrder !== 'string' || !(BG_FRAME_GLYPH_ORDERS as readonly string[]).includes(input.glyphOrder))) {
    return failure(`Unsupported \`glyphOrder\` ${JSON.stringify(input.glyphOrder)}. Supported values: ${BG_FRAME_GLYPH_ORDERS.join(', ')}.`);
  }
  if (input.texture !== undefined && (typeof input.texture !== 'string' || !(BG_FRAME_TEXTURES as readonly string[]).includes(input.texture))) {
    return failure(`Unsupported \`texture\` ${JSON.stringify(input.texture)}. Supported values: ${BG_FRAME_TEXTURES.join(', ')}.`);
  }

  const output = typeof input.output === 'string' && input.output.trim() ? input.output.trim() : null;
  const format = inferBgFrameFormat(output, explicitFormat);

  const rawPalette = typeof input.palette === 'string' ? input.palette.trim() : '';
  const palette: string | string[] | undefined = rawPalette
    ? (rawPalette.includes(',') ? rawPalette.split(',').map(s => s.trim()).filter(Boolean) : rawPalette)
    : undefined;

  const opts: BackgroundFrameOptions = {
    ...(typeof input.finish === 'string' ? { finish: input.finish as BackgroundFrameFinish } : {}),
    ...(palette !== undefined ? { palette } : {}),
    ...(typeof input.charset === 'string' && input.charset.length > 0 ? { charset: input.charset } : {}),
    ...(typeof input.text === 'string' && input.text.length > 0 ? { text: input.text } : {}),
    ...(typeof input.mark === 'string' ? { mark: input.mark as 'glyph' | 'dot' } : {}),
    ...(typeof input.glyphOrder === 'string' ? { glyphOrder: input.glyphOrder as 'tone' | 'text' | 'scatter' } : {}),
    ...(typeof input.texture === 'string' ? { texture: input.texture as 'ramp' | 'letters' } : {}),
    ...(typeof input.contrast === 'number' && Number.isFinite(input.contrast) ? { contrast: input.contrast } : {}),
    ...(typeof input.brightness === 'number' && Number.isFinite(input.brightness) ? { brightness: input.brightness } : {}),
    ...(typeof input.gamma === 'number' && Number.isFinite(input.gamma) && input.gamma > 0 ? { gamma: input.gamma } : {}),
    ...(typeof input.cellAspect === 'number' && Number.isFinite(input.cellAspect) && input.cellAspect > 0 ? { cellAspect: input.cellAspect } : {}),
    ...(typeof input.frame === 'number' && Number.isFinite(input.frame) ? { frame: input.frame } : {}),
    ...(typeof input.fps === 'number' && Number.isFinite(input.fps) ? { fps: input.fps } : {}),
    ...(typeof input.time === 'number' && Number.isFinite(input.time) ? { time: input.time } : {}),
    ...(typeof input.seed === 'number' && Number.isFinite(input.seed) ? { seed: input.seed } : {}),
    ...(typeof input.speed === 'number' && Number.isFinite(input.speed) ? { speed: input.speed } : {}),
    ...(typeof input.width === 'number' && Number.isFinite(input.width) ? { width: input.width } : {}),
    ...(typeof input.height === 'number' && Number.isFinite(input.height) ? { height: input.height } : {}),
    ...(typeof input.cols === 'number' && Number.isFinite(input.cols) ? { cols: input.cols } : {}),
    ...(typeof input.rows === 'number' && Number.isFinite(input.rows) ? { rows: input.rows } : {}),
    ...(typeof input.dither === 'boolean' ? { dither: input.dither } : {}),
    ...(typeof input.ditherAlgorithm === 'string' ? { ditherAlgorithm: input.ditherAlgorithm as DitherAlgorithm } : {}),
    ...(typeof input.ditherColorSpace === 'string' ? { ditherColorSpace: input.ditherColorSpace as 'oklab' | 'rgb' | 'luminance' } : {}),
    ...(typeof input.background === 'string' && input.background.trim() ? { background: input.background.trim() } : {}),
  };

  try {
    if (format === 'png') {
      const pngBytes = renderBackgroundFrame(preset, {
        width: 320,
        height: 180,
        ...opts,
        format: 'png',
      });
      if (output) {
        await mkdir(dirname(output), { recursive: true });
        await writeFile(output, pngBytes);
        return text(`Wrote ${output} (${preset}, PNG, ${pngBytes.byteLength} bytes).`);
      }
      return { content: [{ type: 'image', data: Buffer.from(pngBytes).toString('base64'), mimeType: 'image/png' }] };
    }

    if (format === 'json') {
      const grid = renderBackgroundFrame(preset, { cols: 80, rows: 30, ...opts, format: 'grid' });
      const payload = {
        preset,
        columns: grid.columns,
        rows: grid.rows,
        background: grid.background,
        cellAspect: grid.cellAspect ?? null,
        lines: grid.lines,
        ...(grid.colors ? { colors: Array.from(grid.colors) } : {}),
      };
      const serialized = JSON.stringify(payload, null, 2);
      if (output) {
        await mkdir(dirname(output), { recursive: true });
        await writeFile(output, serialized, 'utf8');
        return text(`Wrote ${output} (${preset}, JSON ${grid.columns}×${grid.rows}).`);
      }
      return text(serialized, payload);
    }

    const rendered = renderBackgroundFrame(preset, { cols: 80, rows: 30, ...opts, format });
    if (output) {
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, rendered, 'utf8');
      return text(`Wrote ${output} (${preset}, ${format.toUpperCase()}).`);
    }
    return text(rendered);
  } catch (err) {
    return failure((err as Error)?.message ?? String(err));
  }
}

export function createStdioMcpHandler(version: string = MCP_DEFAULT_VERSION) {
  return createMcpHandler({
    version,
    mode: 'stdio',
    docs: createDiskDocsProvider(),
    extraTools: LOCAL_TOOLS,
    async onExtraToolCall(name, input) {
      if (name === 'asciify_image') return imageTool(input);
      if (name === 'asciify_text') return textTool(input);
      if (name === 'asciify_background_frame') return backgroundFrameTool(input);
      return null;
    },
  });
}

/** Serves MCP on stdin and stdout (or custom streams for testing) until input closes. */
export async function serveMcp(
  version: string = MCP_DEFAULT_VERSION,
  io?: { input?: NodeJS.ReadableStream; output?: { write(chunk: string): unknown } },
) {
  const handler = createStdioMcpHandler(version);
  const input = io?.input ?? process.stdin;
  const output = io?.output ?? process.stdout;
  const send = (message: Json) => output.write(`${JSON.stringify(message)}\n`);
  const lines = createInterface({ input, crlfDelay: Infinity });
  const pending = new Set<Promise<void>>();
  for await (const line of lines) {
    if (!line.trim()) continue;
    let message: unknown;
    try { message = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    if (Array.isArray(message) && message.length === 0) {
      send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
      continue;
    }
    const batch = Array.isArray(message) ? message : [message];
    for (const item of batch) {
      const id = item && typeof item === 'object' && !Array.isArray(item) && 'id' in item
        ? ((item as Record<string, unknown>).id as string | number | null)
        : null;
      const job = handler
        .handleRequest(item)
        .then(res => { if (res) send(res); })
        .catch(err => {
          send({
            jsonrpc: '2.0',
            id,
            error: { code: -32603, message: (err as Error)?.message ?? String(err) },
          });
        })
        .finally(() => pending.delete(job));
      pending.add(job);
    }
  }
  await Promise.all(pending);
}
