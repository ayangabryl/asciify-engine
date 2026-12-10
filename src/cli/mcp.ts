import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createMcpHandler, MCP_BANNER_FONTS, type Json, type McpDocsProvider, type McpToolDef, type McpToolResult } from '../mcp';
import { MODEL_SHAPES } from '../model/shapes';
import { CHARACTER_SETS } from '../studio/characters';

/*
 * `asciify-engine mcp`: the engine as a Model Context Protocol server over stdio, for agents (Claude Code, Cursor, Codex, VS Code, Windsurf, Zed, Antigravity …).
 * Shares the pure v5 catalog, recipes, background code generator, zero-WebGL SVG dithers, diagrams, resources, and prompts with `https://asciify.org/mcp` via `asciify-engine/mcp`,
 * and layers on local binary media/3D/FIGlet CLI tools isolated in a child process so nothing printed can corrupt the stdio JSON-RPC stream.
 */

const MODES = ['shape', 'tone', 'braille', 'half', 'quad', 'sextant'] as const;
const TEXT_FORMATS = ['text', 'svg', 'html', 'json', 'ansi', 'module'] as const;
const FILE_FORMATS = ['png', 'gif', 'mp4', 'webm'] as const;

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
      + '(PNG, GIF, MP4, WebM, or any format) when `output` is given. Shape mode picks characters by their strokes, so edges read as / | _ ( ).',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: `File path, http(s) URL, or a built-in shape: ${MODEL_SHAPES.join(', ')}.` },
        data: { type: 'string', description: 'Base64 image data, instead of `source` (an attachment).' },
        mimeType: { type: 'string', description: 'The type of `data`, such as image/png or image/heic. Default image/png.' },
        columns: number('Characters across. Default 80 for text, 100 for markup.', 4, 400),
        rows: number('Characters down. Default from the picture and the cell shape.', 2, 400),
        mode: { type: 'string', enum: [...MODES], description: 'shape (default): characters by stroke. tone: by brightness along the charset. braille: 2×4 dots a cell. half, quad, sextant: block characters, 2 to 6 pixels a cell.' },
        charset: { type: 'string', description: `Characters for shape and tone modes, or a named set: ${Object.keys(CHARACTER_SETS).join(', ')}.` },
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

function run(args: string[], timeout = 180_000): Promise<{ stdout: Buffer; stderr: string; code: number }> {
  return new Promise(resolvePromise => {
    execFile(
      process.execPath,
      [process.argv[1], ...args],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } },
      (error, stdout, stderr) =>
        resolvePromise({ stdout: stdout ?? Buffer.alloc(0), stderr: String(stderr ?? '').trim(), code: error ? (typeof error.code === 'number' ? error.code : 1) : 0 }),
    );
  });
}

const text = (value: string): McpToolResult => ({ content: [{ type: 'text', text: value }] });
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
    const args = [source, ...flags(input, {
      columns: '-w', rows: '-H', mode: '--mode', charset: '-c', color: '--color', light: '--light', invert: '--invert',
      contrast: '--contrast', brightness: '--brightness', gamma: '--gamma', frame: '--frame', frames: '--frames', ink: '--ink', background: '--background',
    })];
    if (input.color === false) args.push('--no-color');
    if (format) args.push('--format', format);
    if (output) args.push('-o', output);
    else if (!format || format === 'text') args.push('--still');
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
  const args = ['--text', input.text, ...flags(input, { font: '--font', width: '-w', ink: '--ink' })];
  if (format) args.push('--format', format);
  if (output) args.push('-o', output);
  const { stdout, stderr, code } = await run(args, 60_000);
  if (code) return failure(cleanError(stderr));
  if (output) return text(cleanError(stderr) || `Wrote ${output}.`);
  if (format === 'png') return { content: [{ type: 'image', data: stdout.toString('base64'), mimeType: 'image/png' }] };
  return text(stdout.toString('utf8'));
}

export function createStdioMcpHandler(version: string) {
  return createMcpHandler({
    version,
    mode: 'stdio',
    docs: createDiskDocsProvider(),
    extraTools: LOCAL_TOOLS,
    async onExtraToolCall(name, input) {
      if (name === 'asciify_image') return imageTool(input);
      if (name === 'asciify_text') return textTool(input);
      return null;
    },
  });
}

/** Serves MCP on stdin and stdout until stdin closes. */
export async function serveMcp(version: string) {
  const handler = createStdioMcpHandler(version);
  const send = (message: Json) => process.stdout.write(`${JSON.stringify(message)}\n`);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const pending = new Set<Promise<void>>();
  for await (const line of lines) {
    if (!line.trim()) continue;
    let message: Json;
    try { message = JSON.parse(line) as Json; } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    const batch = Array.isArray(message) ? message as Json[] : [message];
    for (const item of batch) {
      const job = handler.handleRequest(item).then(res => { if (res) send(res); }).finally(() => pending.delete(job));
      pending.add(job);
    }
  }
  await Promise.all(pending);
}
