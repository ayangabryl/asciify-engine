import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { MODEL_SHAPES } from '../model/shapes';
import { CHARACTER_SETS } from '../studio/characters';
import { BANNER_FONTS } from './banner';
import { box, fixDiagram, table, tree, type BorderStyle } from '../diagram';

/*
 * `asciify-engine mcp`: the engine as a Model Context Protocol server over stdio, for agents (Claude, Cursor, VS Code …).
 * Each tool runs the command line itself in a child process, so a tool does exactly what the same flags do in a terminal,
 * and nothing it prints can reach the protocol stream.
 */

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MODES = ['shape', 'tone', 'braille', 'half', 'quad', 'sextant'] as const;
const TEXT_FORMATS = ['text', 'svg', 'html', 'json', 'ansi', 'module'] as const;
const FILE_FORMATS = ['png', 'gif', 'mp4', 'webm'] as const;
const IMAGE_TYPES: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif', 'image/svg+xml': '.svg', 'image/bmp': '.bmp' };

type Json = Record<string, unknown>;
interface Content { type: 'text'; text: string }
interface ImageContent { type: 'image'; data: string; mimeType: string }
interface ToolResult { content: (Content | ImageContent)[]; isError?: boolean }

const number = (description: string, minimum?: number, maximum?: number) => ({ type: 'number', description, ...(minimum !== undefined ? { minimum } : {}), ...(maximum !== undefined ? { maximum } : {}) });

const TOOLS = [
  {
    name: 'asciify_image',
    title: 'Image, GIF, video or 3D model to ASCII art',
    description: 'Converts a picture to ASCII art with asciify-engine: a file path, an http(s) URL, base64 image data, or a built-in 3D shape '
      + `(${MODEL_SHAPES.join(', ')}). Reads PNG, JPEG, WebP, GIF, AVIF, SVG, video (with ffmpeg) and 3D models (.glb, .gltf, .obj, .stl). `
      + 'Returns the art as text (plain text by default, or SVG, HTML, JSON or a JS splash module), a PNG image, or writes a file '
      + '(PNG, GIF, MP4, WebM, or any format) when `output` is given. Shape mode picks characters by their strokes, so edges read as / | _ ( ).',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: `File path, http(s) URL, or a built-in shape: ${MODEL_SHAPES.join(', ')}.` },
        data: { type: 'string', description: 'Base64 image data, instead of `source` (an attachment).' },
        mimeType: { type: 'string', description: 'The type of `data`, such as image/png. Default image/png.' },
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
    description: `Draws text as a large ASCII banner in a FIGlet font: ${BANNER_FONTS.join(', ')}. Returns text, SVG or HTML, or writes a file.`,
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        text: { type: 'string', description: 'The words to draw.' },
        font: { type: 'string', enum: [...BANNER_FONTS], description: 'Default Standard.' },
        width: number('Wrap at this many columns. Default 100.', 20, 400),
        format: { type: 'string', enum: ['text', 'svg', 'html', 'png', 'module'], description: 'Default text.' },
        output: { type: 'string', description: 'Write to this file instead.' },
        ink: { type: 'string', description: 'A colour, or several comma-separated for a gradient across the banner (svg, html, png).' },
      },
    },
  },
  {
    name: 'asciify_fix_diagram',
    title: 'Line up a box-drawing diagram',
    description: 'Lines up a box-drawing or ASCII (+--+) diagram whose edges wander, as diagrams written by language models do: rows pushed '
      + 'out by emoji or CJK characters (two columns each), right edges a space short or long, borders a dash off, in boxes, nested '
      + 'boxes, boxes side by side and tables. Text is never cut. Run it on any diagram before showing it.',
    inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string', description: 'The diagram.' } } },
  },
  {
    name: 'asciify_table',
    title: 'A text table that lines up',
    description: 'Rows as a text table whose columns line up, measuring CJK and emoji by the columns they take. Borders: single, rounded, double, heavy, ascii, none, or markdown (a GitHub table).',
    inputSchema: {
      type: 'object',
      required: ['rows'],
      properties: {
        rows: { type: 'array', items: { type: 'array', items: { type: ['string', 'number', 'boolean', 'null'] } }, description: 'Rows of cells; the first is the header.' },
        header: { type: 'boolean', description: 'The first row is a header. Default true.' },
        border: { type: 'string', enum: ['single', 'rounded', 'double', 'heavy', 'ascii', 'none', 'markdown'], description: 'Default single.' },
        align: { type: 'string', enum: ['left', 'center', 'right'], description: 'For every column. Default: numbers right, the rest left.' },
        maxColumnWidth: number('Wrap cells wider than this many columns.', 4, 400),
      },
    },
  },
  {
    name: 'asciify_box',
    title: 'Text in a box',
    description: 'Text in a box drawn with box-drawing characters, edges in line whatever it holds, with an optional title in its top border.',
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        text: { type: 'string', description: 'What goes inside; newlines start new lines.' },
        title: { type: 'string' },
        border: { type: 'string', enum: ['rounded', 'single', 'double', 'heavy', 'ascii'], description: 'Default rounded.' },
        width: number('Wrap the text to this many columns.', 4, 400),
        align: { type: 'string', enum: ['left', 'center', 'right'] },
      },
    },
  },
  {
    name: 'asciify_tree',
    title: 'A file tree',
    description: 'A tree drawn with ├── └──, from a list of paths (["src/a.ts", "src/b/c.ts"]) or a nested object.',
    inputSchema: {
      type: 'object',
      properties: {
        paths: { type: 'array', items: { type: 'string' }, description: 'Paths, / between folders.' },
        object: { type: 'object', description: 'A nested object instead: { "src": { "a.ts": null } }.' },
        style: { type: 'string', enum: ['unicode', 'ascii'] },
      },
    },
  },
  {
    name: 'asciify_options',
    title: 'What asciify-engine can do',
    description: 'Lists the modes, named character sets, banner fonts, output formats, built-in 3D shapes and documentation topics, so the other tools can be called with valid values.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'asciify_docs',
    title: 'asciify-engine documentation',
    description: 'Returns a page of the asciify-engine reference as Markdown: how to add ASCII components, backgrounds, GPU glyph fields and heroes to a website, '
      + 'convert media in Node, the browser or at the edge, the command line, styles, performance and upgrading. Start with "skill" for the map of every topic.',
    inputSchema: {
      type: 'object',
      required: ['topic'],
      properties: { topic: { type: 'string', description: 'A topic name from asciify_options, such as skill, kit, components, headless, cli, glyph-field, looks or performance.' } },
    },
  },
] as const;

/** The skill folder that ships in the package. */
const skillFolder = () => fileURLToPath(new URL('../skills/asciify-engine/', import.meta.url));
async function topics(): Promise<string[]> {
  const references = await readdir(join(skillFolder(), 'references')).catch(() => [] as string[]);
  return ['skill', ...references.filter(name => name.endsWith('.md')).map(name => name.slice(0, -3)).sort()];
}

function run(args: string[], timeout = 180_000): Promise<{ stdout: Buffer; stderr: string; code: number }> {
  return new Promise(resolve => {
    execFile(process.execPath, [process.argv[1], ...args], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } },
      (error, stdout, stderr) => resolve({ stdout: stdout ?? Buffer.alloc(0), stderr: String(stderr ?? '').trim(), code: error ? (typeof error.code === 'number' ? error.code : 1) : 0 }));
  });
}

const text = (value: string): ToolResult => ({ content: [{ type: 'text', text: value }] });
const failure = (value: string): ToolResult => ({ content: [{ type: 'text', text: value }], isError: true });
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

async function imageTool(input: Json): Promise<ToolResult> {
  let dir: string | null = null;
  try {
    let source = typeof input.source === 'string' ? input.source : '';
    if (typeof input.data === 'string' && input.data) {
      const type = typeof input.mimeType === 'string' ? input.mimeType : 'image/png';
      dir = await mkdtemp(join(tmpdir(), 'asciify-mcp-'));
      source = join(dir, `input${IMAGE_TYPES[type] ?? '.png'}`);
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

async function textTool(input: Json): Promise<ToolResult> {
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

async function optionsTool(): Promise<ToolResult> {
  const sets = Object.entries(CHARACTER_SETS).map(([name, set]) => `${name} (${set.label}): ${JSON.stringify(set.chars)}`);
  return text([
    `Modes: ${MODES.join(', ')}.`,
    `Character sets (charset):\n${sets.map(s => `- ${s}`).join('\n')}`,
    `Banner fonts: ${BANNER_FONTS.join(', ')}.`,
    `Formats: ${[...TEXT_FORMATS, ...FILE_FORMATS].join(', ')}.`,
    `Built-in 3D shapes (source): ${MODEL_SHAPES.join(', ')}.`,
    `Documentation topics (asciify_docs): ${(await topics()).join(', ')}.`,
  ].join('\n\n'));
}

async function docsTool(input: Json): Promise<ToolResult> {
  const topic = typeof input.topic === 'string' ? input.topic.trim().replace(/\.md$/, '').toLowerCase() : '';
  const known = await topics();
  if (!known.includes(topic)) return failure(`No topic "${topic}". Topics: ${known.join(', ')}.`);
  const folder = skillFolder();
  const file = topic === 'skill' ? join(folder, 'SKILL.md') : join(folder, 'references', `${topic}.md`);
  if (!(await stat(file).catch(() => null))) return failure(`The documentation is not in this install. Read it at https://asciify.org/skill.`);
  // Links between pages become topic names an agent can ask for.
  return text((await readFile(file, 'utf8')).replace(/\]\((?:references\/)?([\w-]+)\.md(#[\w-]*)?\)/g, (_, name: string) => `](asciify_docs topic "${name}")`));
}

async function call(name: string, input: Json): Promise<ToolResult> {
  switch (name) {
    case 'asciify_image': return imageTool(input);
    case 'asciify_text': return textTool(input);
    case 'asciify_fix_diagram': {
      if (typeof input.text !== 'string') return failure('Give `text`, the diagram.');
      const fixed = fixDiagram(input.text);
      return text(fixed.text);
    }
    case 'asciify_table': {
      if (!Array.isArray(input.rows) || !input.rows.every(Array.isArray)) return failure('Give `rows`, an array of rows, each an array of cells.');
      return text(table(input.rows as (string | number | boolean | null)[][], {
        header: input.header !== false, border: (input.border as BorderStyle | 'markdown') ?? 'single',
        ...(typeof input.align === 'string' ? { align: input.align as 'left' | 'center' | 'right' } : {}),
        ...(typeof input.maxColumnWidth === 'number' ? { maxColumnWidth: input.maxColumnWidth } : {}),
      }));
    }
    case 'asciify_box': {
      if (typeof input.text !== 'string') return failure('Give `text`, what goes inside.');
      return text(box(input.text, {
        border: (input.border as BorderStyle) ?? 'rounded', ...(typeof input.title === 'string' ? { title: input.title } : {}),
        ...(typeof input.width === 'number' ? { width: input.width } : {}), ...(typeof input.align === 'string' ? { align: input.align as 'left' | 'center' | 'right' } : {}),
      }));
    }
    case 'asciify_tree': {
      const source = Array.isArray(input.paths) ? (input.paths as string[]) : input.object && typeof input.object === 'object' ? (input.object as Record<string, unknown>) : null;
      if (!source) return failure('Give `paths` (a list of paths) or `object` (a nested object).');
      return text(tree(source, { style: input.style === 'ascii' ? 'ascii' : 'unicode' }));
    }
    case 'asciify_options': return optionsTool();
    case 'asciify_docs': return docsTool(input);
    default: throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
  }
}

/** Serves MCP on stdin and stdout until stdin closes. */
export async function serveMcp(version: string) {
  const send = (message: Json) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const pending = new Set<Promise<void>>();
  const handle = async (message: Json) => {
    const { id, method } = message as { id?: string | number; method?: string };
    const params = (message.params ?? {}) as Json;
    const reply = (result: unknown) => { if (id !== undefined) send({ id, result }); };
    const error = (code: number, text: string) => { if (id !== undefined) send({ id, error: { code, message: text } }); };
    try {
      switch (method) {
        case 'initialize': {
          const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : PROTOCOLS[0];
          reply({
            protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'asciify-engine', title: 'asciify-engine', version },
            instructions: 'ASCII art from images, GIFs, video, 3D models and text; text diagrams, tables, boxes and trees that line up, and a fixer for diagrams whose edges wander; and the asciify-engine reference for building ASCII components and backgrounds into websites. Call asciify_options for valid values.',
          });
          return;
        }
        case 'ping': reply({}); return;
        case 'tools/list': reply({ tools: TOOLS }); return;
        case 'tools/call': reply(await call(String(params.name ?? ''), (params.arguments ?? {}) as Json)); return;
        case 'resources/list': reply({ resources: [] }); return;
        case 'prompts/list': reply({ prompts: [] }); return;
        default:
          if (typeof method === 'string' && method.startsWith('notifications/')) return;
          error(-32601, `Method not found: ${method}`);
      }
    } catch (e) {
      const code = (e as { code?: unknown }).code;
      error(typeof code === 'number' ? code : -32603, (e as Error)?.message ?? String(e));
    }
  };
  for await (const line of lines) {
    if (!line.trim()) continue;
    let message: Json;
    try { message = JSON.parse(line) as Json; } catch { send({ id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    const batch = Array.isArray(message) ? message as Json[] : [message];
    for (const item of batch) {
      const job = handle(item).finally(() => pending.delete(job));
      pending.add(job);
    }
  }
  await Promise.all(pending);
}
