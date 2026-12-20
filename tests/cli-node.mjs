// The command line, as a user runs it: images (PNG, GIF), standard input, 3D models (built-in shapes, OBJ, binary STL), every
// output format, the sub-cell modes, video through ffmpeg when it is installed, errors, and the interactive terminal view
// in a pseudo-terminal (through Python's pty, when Python is there).
// npm run build && node tests/cli-node.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = path.join(root, 'dist/cli.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asciify-cli-'));
const failures = [];
const check = (name, fn) => {
  try { fn(); console.log(`ok   ${name}`); } catch (error) { console.log(`FAIL ${name}\n     ${String(error.message).split('\n').slice(0, 6).join('\n     ')}`); failures.push(name); }
};
const run = (args, options = {}) => spawnSync(process.execPath, [cli, ...args], { encoding: options.encoding ?? 'utf8', input: options.input, cwd: dir, env: { ...process.env, NO_COLOR: '', FORCE_COLOR: '', COLORTERM: '', ...options.env }, timeout: 60000 });

// A PNG: a bright disc on a dark ground, with a gradient.
const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = buf => { let c = -1; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
function png(width, height, paint) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(paint(x, y), y * (width * 4 + 1) + 1 + x * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const disc = (cx, cy, r) => (x, y) => { const on = Math.hypot(x - cx, y - cy) < r; return [on ? 250 : 20 + x / 4, on ? 200 : 20, on ? 60 : 40 + y / 3, 255]; };
fs.writeFileSync(path.join(dir, 'disc.png'), png(160, 100, disc(60, 50, 30)));

// An animated GIF: the disc moving across, four frames.
const { GIFEncoder, quantize, applyPalette } = createRequire(import.meta.url)('gifenc');
const gif = GIFEncoder();
for (let f = 0; f < 4; f++) {
  const data = new Uint8Array(80 * 50 * 4);
  for (let y = 0; y < 50; y++) for (let x = 0; x < 80; x++) data.set(disc(15 + f * 15, 25, 12)(x * 2, y * 2).map((v, k) => (k < 3 ? v : 255)), (y * 80 + x) * 4);
  const palette = quantize(data, 16);
  gif.writeFrame(applyPalette(data, palette), 80, 50, { palette, delay: 120 });
}
gif.finish();
fs.writeFileSync(path.join(dir, 'move.gif'), gif.bytes());

// An OBJ cube and a binary STL tetrahedron.
fs.writeFileSync(path.join(dir, 'cube.obj'), ['v -1 -1 -1', 'v 1 -1 -1', 'v 1 1 -1', 'v -1 1 -1', 'v -1 -1 1', 'v 1 -1 1', 'v 1 1 1', 'v -1 1 1',
  'f 1 2 3 4', 'f 5 8 7 6', 'f 1 5 6 2', 'f 2 6 7 3', 'f 3 7 8 4', 'f 5 1 4 8'].join('\n'));
{
  const tris = [[[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 0, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 0], [0, 1, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]]];
  const buf = Buffer.alloc(84 + 50 * tris.length);
  buf.writeUInt32LE(tris.length, 80);
  tris.forEach((tri, i) => tri.forEach((v, k) => v.forEach((c, j) => buf.writeFloatLE(c, 84 + i * 50 + 12 + k * 12 + j * 4))));
  fs.writeFileSync(path.join(dir, 'tetra.stl'), buf);
}

check('--help and --version', () => {
  const help = run(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /USAGE/);
  const version = run(['--version']);
  assert.equal(version.stdout.trim(), JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
});

check('a PNG becomes 80 columns of text in a pipe', () => {
  const r = run(['disc.png']);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trimEnd().split('\n');
  assert.ok(lines.length > 10 && lines.every(line => line.length === 80), `${lines.length} lines`);
  assert.ok(!/\x1b\[/.test(r.stdout), 'no escape codes in a pipe');
  // The disc is on the left: more ink there.
  const ink = (from, to) => lines.map(l => l.slice(from, to)).join('').replace(/\s/g, '').length;
  assert.ok(ink(20, 40) > 0);
});

check('width, height and the sub-cell modes', () => {
  const r = run(['disc.png', '-w', '40', '--braille']);
  const lines = r.stdout.trimEnd().split('\n');
  assert.ok(lines.every(line => [...line].length === 40 && [...line].every(ch => ch.codePointAt(0) >= 0x2800 && ch.codePointAt(0) <= 0x28ff)));
  const half = run(['disc.png', '-w', '30', '-H', '8', '--half', '--color', '-f', 'ansi']);
  assert.match(half.stdout, /\x1b\[38;2;\d+;\d+;\d+;48;2;/);
  assert.equal(half.stdout.trimEnd().split('\n').length, 8);
  const sextant = run(['disc.png', '-w', '20', '--sextant']);
  assert.ok(sextant.stdout.replace(/\r?\n$/, '').split('\n').every(line => [...line].length === 20));
});

check('SVG, HTML and JSON files', () => {
  assert.equal(run(['disc.png', '-o', 'disc.svg', '--title', 'A disc']).status, 0);
  const svg = fs.readFileSync(path.join(dir, 'disc.svg'), 'utf8');
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(svg, /<title>A disc<\/title>/);
  assert.match(svg, /<tspan fill="#/);
  assert.equal(run(['disc.png', '-o', 'disc.html']).status, 0);
  assert.match(fs.readFileSync(path.join(dir, 'disc.html'), 'utf8'), /^<!doctype html>[\s\S]*<pre/);
  assert.equal(run(['disc.png', '-o', 'disc.json', '-w', '50']).status, 0);
  const json = JSON.parse(fs.readFileSync(path.join(dir, 'disc.json'), 'utf8'));
  assert.equal(json.columns, 50);
  assert.equal(json.frames.length, 1);
  assert.equal(json.frames[0].colors.length, json.columns * json.rows * 3);
});

check('standard input', () => {
  const r = run(['-', '-w', '32'], { input: fs.readFileSync(path.join(dir, 'disc.png')), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.trimEnd().split('\n').every(line => line.length === 32));
});

check('an animated GIF becomes an animated SVG, and its first frame in a pipe', () => {
  assert.equal(run(['move.gif', '-o', 'move.svg', '-w', '40']).status, 0);
  const svg = fs.readFileSync(path.join(dir, 'move.svg'), 'utf8');
  assert.equal((svg.match(/<g class="f f\d/g) ?? []).length, 4);
  assert.match(svg, /@keyframes s0/);
  assert.match(svg, /animation-duration:0\.4800s/);
  const first = run(['move.gif', '-w', '40']);
  assert.equal(first.status, 0);
  assert.match(first.stderr, /first frame/);
  const all = run(['move.gif', '-w', '40', '-o', 'move.json']);
  assert.equal(all.status, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'move.json'), 'utf8')).frames.length, 4);
});

check('built-in shapes and 3D model files', () => {
  const torus = run(['torus', '-w', '60']);
  assert.equal(torus.status, 0, torus.stderr);
  const lines = torus.stdout.trimEnd().split('\n');
  // A square view (30 rows) with the empty rows above and below the torus left out.
  assert.ok(lines.length >= 12 && lines.length < 30, `${lines.length} rows`);
  assert.ok(lines[0].trim() && lines.at(-1).trim(), 'no empty first or last row');
  assert.ok(lines.join('').replace(/\s/g, '').length > 300);
  const cube = run(['cube.obj', '-w', '50']);
  assert.equal(cube.status, 0, cube.stderr);
  assert.ok(cube.stdout.replace(/\s/g, '').length > 100);
  const tetra = run(['tetra.stl', '-w', '50', '--shade', 'toon']);
  assert.equal(tetra.status, 0, tetra.stderr);
  assert.ok(tetra.stdout.replace(/\s/g, '').length > 50);
  assert.equal(run(['knot', '--spin', '90', '--frames', '6', '-o', 'knot.svg', '-w', '40']).status, 0);
  assert.equal((fs.readFileSync(path.join(dir, 'knot.svg'), 'utf8').match(/<g class="f f\d/g) ?? []).length, 6);
});

check('a text banner', () => {
  const r = run(['--text', 'HI']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.replace(/\s/g, '').length > 20);
});

check('errors say what went wrong', () => {
  const missing = run(['nope.png']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /No such file: nope\.png/);
  const flag = run(['disc.png', '--frobnicate']);
  assert.equal(flag.status, 1);
  assert.match(flag.stderr, /Unknown option --frobnicate/);
  fs.writeFileSync(path.join(dir, 'junk.bin'), Buffer.from('not a picture at all'));
  const junk = run(['junk.bin']);
  assert.equal(junk.status, 1);
  assert.match(junk.stderr, /Cannot read/);
});

const { decodeImage } = await import(new URL('../dist/decode.js', import.meta.url).href);

check('pictures: PNG, an animated PNG and a GIF, checked by decoding them', () => {
  assert.equal(run(['disc.png', '-w', '40', '-o', 'disc-art.png']).status, 0);
  const png = decodeImage(fs.readFileSync(path.join(dir, 'disc-art.png')));
  assert.equal(png.width, 40 * 10);
  assert.equal(png.frames.length, 1);
  assert.equal(run(['move.gif', '-w', '30', '-o', 'move-art.png']).status, 0);
  const apng = decodeImage(fs.readFileSync(path.join(dir, 'move-art.png')));
  assert.equal(apng.frames.length, 4, 'every frame of the GIF');
  assert.equal(run(['move.gif', '-w', '30', '--half', '-o', 'move-art.gif']).status, 0);
  const gif = decodeImage(fs.readFileSync(path.join(dir, 'move-art.gif')));
  assert.equal(gif.frames.length, 4);
  assert.equal(gif.loop, 0, 'plays forever');
  // Bigger cells, a transparent ground.
  assert.equal(run(['disc.png', '-w', '20', '--font-size', '32', '--background', 'transparent', '-o', 'big.png']).status, 0);
  const big = decodeImage(fs.readFileSync(path.join(dir, 'big.png')));
  assert.equal(big.width, 20 * 16);
  assert.equal(big.frames[0].data[3], 0, 'transparent corner');
  // A PNG is never written to a terminal, and an unknown extension is refused.
  const unknown = run(['disc.png', '-o', 'art.xyz']);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Cannot tell what to write/);
});

check('several inputs: one file each with {name}, or printed under their names', () => {
  fs.copyFileSync(path.join(dir, 'disc.png'), path.join(dir, 'second.png'));
  const r = run(['disc.png', 'second.png', '-o', 'many/{name}.svg']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(dir, 'many/disc.svg')) && fs.existsSync(path.join(dir, 'many/second.svg')));
  const printed = run(['disc.png', 'second.png', '-w', '20']);
  assert.match(printed.stdout, /==> disc\.png <==[\s\S]*==> second\.png <==/);
  const bad = run(['disc.png', 'second.png', '-o', 'one.svg']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /needs \{name\} in it or a folder/);
});

check('crop, flip, one frame, and the braille threshold', () => {
  const whole = run(['disc.png', '-w', '40']).stdout, flipped = run(['disc.png', '-w', '40', '--flip', 'h']).stdout;
  assert.notEqual(whole, flipped);
  // The left half of the picture, where the disc is: wider than tall at 40 columns, so more rows than the whole.
  const cropped = run(['disc.png', '-w', '40', '--crop', '0,0,0.5,1']).stdout.trimEnd().split('\n');
  assert.ok(cropped.length > whole.trimEnd().split('\n').length);
  const frame = run(['move.gif', '-w', '30', '--frame', '3']);
  assert.equal(frame.status, 0, frame.stderr);
  assert.ok(!/first frame/.test(frame.stderr));
  assert.equal(run(['move.gif', '--frame', '9']).status, 1);
  const light = run(['disc.png', '-w', '30', '--braille', '--threshold', '0.1']).stdout, dark = run(['disc.png', '-w', '30', '--braille', '--threshold', '0.9']).stdout;
  const dots = text => [...text].reduce((n, ch) => { const c = ch.codePointAt(0) - 0x2800; let b = 0; for (let v = c; v > 0; v >>= 1) b += v & 1; return n + (c > 0 && c < 256 ? b : 0); }, 0);
  assert.ok(dots(light) > dots(dark), 'a lower threshold lights more dots');
  // Contrast reaches the sub-cell modes too.
  assert.notEqual(run(['disc.png', '-w', '30', '--half']).stdout, run(['disc.png', '-w', '30', '--half', '--contrast', '2']).stdout);
});

check('--ink means one colour; models in folders find their files; errors are one line', () => {
  assert.equal(run(['disc.png', '-o', 'ink.svg', '--dark-ink', '#eeeeee']).status, 0);
  assert.ok(!/<tspan fill/.test(fs.readFileSync(path.join(dir, 'ink.svg'), 'utf8')), 'no per-character colours with --dark-ink');
  fs.mkdirSync(path.join(dir, 'sub'), { recursive: true });
  const tri = Buffer.alloc(36); [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => tri.writeFloatLE(v, i * 4));
  fs.writeFileSync(path.join(dir, 'sub/tri.bin'), tri);
  const gltf = { asset: { version: '2.0' }, buffers: [{ uri: 'tri.bin', byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0 };
  fs.writeFileSync(path.join(dir, 'sub/tri.gltf'), JSON.stringify(gltf));
  const relative = run(['sub/tri.gltf', '-w', '30']);
  assert.equal(relative.status, 0, relative.stderr);
  fs.writeFileSync(path.join(dir, 'draco.gltf'), JSON.stringify({ ...gltf, extensionsUsed: ['KHR_draco_mesh_compression'], extensionsRequired: ['KHR_draco_mesh_compression'] }));
  const draco = run(['draco.gltf']);
  assert.equal(draco.status, 1);
  assert.match(draco.stderr, /re-export it without mesh compression/);
  assert.ok(!/\n\s+at /.test(draco.stderr), 'no stack trace');
});

check('mcp: a Model Context Protocol server on stdio, its tools doing what the flags do', () => {
  const messages = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'asciify_image', arguments: { source: 'torus', columns: 30 } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'asciify_text', arguments: { text: 'Hi', font: 'Small' } } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'asciify_image', arguments: { source: path.join(dir, 'nope.png') } } },
    { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'asciify_image', arguments: { data: fs.readFileSync(path.join(dir, 'disc.png')).toString('base64'), mimeType: 'image/png', columns: 24 } } },
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'asciify_docs', arguments: { topic: 'cli' } } },
    { jsonrpc: '2.0', id: 8, method: 'nope' },
    { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'asciify_fix_diagram', arguments: { text: '┌────┐\n│ 小明   │\n└────┘' } } },
    { jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'asciify_table', arguments: { rows: [['a', 'b'], ['小明', 1]], border: 'markdown' } } },
  ];
  const r = spawnSync(process.execPath, [cli, 'mcp'], { input: messages.map(m => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8', cwd: dir, timeout: 60000 });
  const replies = new Map(r.stdout.trim().split('\n').map(line => JSON.parse(line)).map(m => [m.id, m]));
  assert.equal(replies.get(1).result.serverInfo.name, 'asciify-engine');
  const toolNames = replies.get(2).result.tools.map(t => t.name);
  for (const name of ['asciify_catalog', 'asciify_recipe', 'asciify_background_code', 'asciify_dither_svg', 'asciify_image', 'asciify_text', 'asciify_fix_diagram', 'asciify_table', 'asciify_box', 'asciify_tree', 'asciify_options', 'asciify_docs']) {
    assert.ok(toolNames.includes(name), `missing MCP tool ${name}`);
  }
  const torus = replies.get(3).result.content[0].text;
  assert.ok(torus.split('\n').some(line => line.trim().length > 20), 'a torus in characters');
  assert.ok(!/\x1b\[/.test(torus), 'no escape codes');
  assert.ok(replies.get(4).result.content[0].text.includes('|'), 'a banner');
  assert.equal(replies.get(5).result.isError, true);
  assert.match(replies.get(5).result.content[0].text, /No such file/);
  assert.ok(replies.get(6).result.content[0].text.trim().length > 0, 'a base64 attachment converted');
  assert.match(replies.get(7).result.content[0].text, /As an MCP server/);
  assert.equal(replies.get(8).error.code, -32601);
  assert.ok(!replies.has(undefined), 'no reply to a notification');
  assert.equal(replies.get(9).result.content[0].text, '┌──────┐\n│ 小明 │\n└──────┘');
  assert.equal(replies.get(10).result.content[0].text.split('\n')[2], '| 小明 |   1 |');
});

check('--fix lines up a diagram from a file or standard input', () => {
  fs.writeFileSync(path.join(dir, 'diagram.txt'), '+------+\n| ok    |\n+------+\n');
  const file = run(['--fix', 'diagram.txt']);
  assert.equal(file.status, 0, file.stderr);
  assert.equal(file.stdout, '+------+\n| ok   |\n+------+\n');
  const piped = run(['--fix'], { input: 'no diagram here\n' });
  assert.equal(piped.stdout, 'no diagram here\n');
  assert.match(piped.stderr, /No boxes/);
});

check('help fits 80 columns in a pipe, with no escape codes; --skill gives the skill with links that open', () => {
  const help = run(['--help']);
  assert.ok(help.stdout.split('\n').every(line => line.length <= 80), 'every line 80 columns or less');
  assert.ok(!help.stdout.includes('\x1b'), 'plain in a pipe');
  const skill = run(['--skill']);
  assert.equal(skill.status, 0, skill.stderr);
  assert.match(skill.stdout, /^---\nname: asciify-engine/);
  const links = [...skill.stdout.matchAll(/\]\((\/[^)#]+)(#[^)]*)?\)/g)].map(m => m[1]);
  assert.ok(links.length > 10, 'reference links made absolute');
  for (const link of new Set(links)) assert.ok(fs.existsSync(link), `${link} exists`);
  const typo = run(['disc.png', '--brail']);
  assert.equal(typo.status, 1);
  assert.match(typo.stderr, /^asciify-engine: Unknown option --brail\. Did you mean --braille\?/);
});

check('--ink with several colours is a ramp; one --ink colours ANSI; a banner runs a ramp across', () => {
  assert.equal(run(['disc.png', '-w', '40', '--tone', '--ink', '#102030,#e0f0ff', '-o', 'ramp.svg']).status, 0);
  const fills = new Set([...fs.readFileSync(path.join(dir, 'ramp.svg'), 'utf8').matchAll(/fill="(#[0-9a-f]{6})"/g)].map(m => m[1]));
  assert.ok(fills.size > 3, `several colours along the ramp (${fills.size})`);
  assert.ok([...fills].every(hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return r <= g && g <= b; }), 'only colours between the two stops');
  assert.equal(run(['disc.png', '-w', '30', '--ink', '#ff8800', '-o', 'one.ans']).status, 0);
  const one = fs.readFileSync(path.join(dir, 'one.ans'), 'utf8');
  assert.ok(one.includes('\x1b[38;2;255;136;0m') && !/38;2;(?!255;136;0m)/.test(one), 'every character in the one ink');
  assert.equal(run(['--text', 'Hi', '--ink', '#ff0000,#0000ff', '-o', 'hi.ans']).status, 0);
  const codes = [...fs.readFileSync(path.join(dir, 'hi.ans'), 'utf8').matchAll(/38;2;(\d+);\d+;(\d+)m/g)].map(m => [+m[1], +m[2]]);
  assert.ok(codes[0][0] > codes[0][1] && codes.at(-1)[1] > codes.at(-1)[0], 'red at the left, blue at the right');
});

check('named character sets and --relief', () => {
  const standard = run(['disc.png', '-w', '40', '--tone', '-c', 'standard']).stdout;
  assert.ok([...standard.replace(/\s/g, '')].every(ch => ' .:-=+*#%@'.includes(ch)), 'only the standard ramp');
  // A flat logo: one colour on transparency with a square cut out. Flat, it is one character; lit, it uses the ramp.
  fs.writeFileSync(path.join(dir, 'flat.png'), png(120, 120, (x, y) => {
    const inside = Math.hypot(x - 60, y - 60) < 54, cut = Math.abs(x - 60) < 14 && Math.abs(y - 60) < 14;
    return inside && !cut ? [40, 90, 200, 255] : [0, 0, 0, 0];
  }));
  const share = args => {
    const cells = [...run(['flat.png', '-w', '30', '--tone', '-c', 'standard', '--dither', 'none', ...args]).stdout.replace(/\s/g, '')];
    const counts = {};
    for (const ch of cells) counts[ch] = (counts[ch] ?? 0) + 1;
    return Math.max(...Object.values(counts)) / cells.length;
  };
  const flat = share([]), lit = share(['--relief']);
  assert.ok(flat > 0.7, `flat: one character for most of it (${flat.toFixed(2)})`);
  assert.ok(lit < 0.45, `lit: spread along the ramp (${lit.toFixed(2)})`);
});

check('a module for another command: plain in a pipe, colour in a terminal, CommonJS and TypeScript too', () => {
  for (const name of ['splash.mjs', 'splash.cjs', 'splash.ts']) {
    const r = run(['flat.png', '--relief', '--tone', '-c', 'standard', '--ink', '#1d4d2b,#3ccf7e,#e8ffd9', '-o', name]);
    assert.equal(r.status, 0, r.stderr);
  }
  assert.match(fs.readFileSync(path.join(dir, 'splash.ts'), 'utf8'), /type Stream = /);
  const probe = (file, env, tty) => spawnSync(process.execPath, [...(file.endsWith('.cjs') ? [] : ['--input-type=module']), '-e', `
    const m = ${file.endsWith('.cjs') ? `require(${JSON.stringify(path.join(dir, file))})` : `await import(${JSON.stringify(path.join(dir, file))})`};
    process.stdout.write(JSON.stringify({ text: m.splash({ isTTY: ${tty}, columns: 200 }), columns: m.art.columns, rows: m.art.rows, printed: m.print({ write() {}, columns: 10 }) }));
  `], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '', FORCE_COLOR: '', COLORTERM: '', TERM_PROGRAM: '', ...env } });
  const piped = JSON.parse(probe('splash.mjs', {}, false).stdout || '{}');
  assert.equal(piped.columns, 48, 'a module is 48 columns by default');
  assert.ok(!piped.text.includes('\x1b'), 'plain text in a pipe');
  assert.equal(piped.text.trimEnd().split('\n').length, piped.rows);
  assert.ok(piped.text.split('\n')[0].trim() && piped.text.trimEnd().split('\n').at(-1).trim(), 'no empty rows above or below');
  assert.equal(piped.printed, false, 'print() leaves out art wider than the terminal');
  assert.ok(JSON.parse(probe('splash.mjs', { COLORTERM: 'truecolor' }, true).stdout).text.includes('\x1b[0;38;2;'), '24-bit in a truecolor terminal');
  assert.ok(JSON.parse(probe('splash.mjs', {}, true).stdout).text.includes('\x1b[0;38;5;'), '256 colours otherwise');
  assert.ok(!JSON.parse(probe('splash.mjs', { NO_COLOR: '1', COLORTERM: 'truecolor' }, true).stdout).text.includes('\x1b'), 'none under NO_COLOR');
  assert.ok(JSON.parse(probe('splash.cjs', { COLORTERM: 'truecolor' }, true).stdout).text.includes('\x1b[0;38;2;'), 'CommonJS');
});

const ffmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
if (ffmpeg) {
  check('video through ffmpeg', () => {
    const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10:duration=1', '-pix_fmt', 'yuv420p', path.join(dir, 'clip.mp4')]);
    assert.equal(made.status, 0, String(made.stderr));
    const r = run(['clip.mp4', '-o', 'clip.svg', '--frames', '5', '-w', '48']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal((fs.readFileSync(path.join(dir, 'clip.svg'), 'utf8').match(/<g class="f f\d/g) ?? []).length, 5);
    const still = run(['clip.mp4', '-w', '48']);
    assert.equal(still.status, 0, still.stderr);
    assert.ok(still.stdout.trimEnd().split('\n').every(line => line.length === 48));
    // From a pipe, as a GIF and an MP4, a start time and one frame.
    const piped = run(['-', '-o', 'piped.svg', '--frames', '3', '-w', '40'], { input: fs.readFileSync(path.join(dir, 'clip.mp4')), encoding: 'utf8' });
    assert.equal(piped.status, 0, piped.stderr);
    assert.equal((fs.readFileSync(path.join(dir, 'piped.svg'), 'utf8').match(/<g class="f f\d/g) ?? []).length, 3);
    assert.equal(run(['clip.mp4', '--frames', '4', '-w', '32', '-o', 'clip.gif']).status, 0);
    assert.equal(decodeImage(fs.readFileSync(path.join(dir, 'clip.gif'))).frames.length, 4);
    assert.equal(run(['torus', '--spin', '--frames', '6', '-w', '32', '-o', 'torus.mp4']).status, 0);
    const probe = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', path.join(dir, 'torus.mp4')], { encoding: 'utf8' });
    assert.equal(probe.stdout.trim(), '6');
    const later = run(['clip.mp4', '--start', '0.5', '--frame', '2', '-w', '32']);
    assert.equal(later.status, 0, later.stderr);
    // A still picture ffmpeg reads (WebP here) is a picture, not a one-frame video (skip when ffmpeg lacks libwebp).
    const madeWebp = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=1:duration=1', '-frames:v', '1', path.join(dir, 'shot.webp')]);
    if (madeWebp.status === 0 && fs.existsSync(path.join(dir, 'shot.webp'))) {
      const webp = run(['shot.webp', '-w', '30']);
      assert.equal(webp.status, 0, webp.stderr);
    }
  });
} else console.log('skip video (no ffmpeg)');

// The live view, in a pseudo-terminal: it takes the alternate screen, draws, quits on q and puts the terminal back.
const python = spawnSync('python3', ['-c', 'import pty'], { stdio: 'ignore' }).status === 0;
if (python && process.platform !== 'win32') {
  check('the 3D view in a terminal: draws, quits on q, restores the terminal', () => {
    const script = `
import os, pty, sys, time, select
pid, fd = pty.fork()
if pid == 0:
    os.environ['COLUMNS'] = '100'; os.environ['LINES'] = '30'
    os.execv(sys.argv[1], [sys.argv[1], sys.argv[2], 'torus'])
import fcntl, termios, struct
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 30, 100, 0, 0))
out = b''
end = time.time() + 2.5
while time.time() < end:
    r, _, _ = select.select([fd], [], [], 0.1)
    if r:
        try: out += os.read(fd, 65536)
        except OSError: break
os.write(fd, b'q')
end = time.time() + 5
while time.time() < end:
    r, _, _ = select.select([fd], [], [], 0.1)
    if r:
        try:
            data = os.read(fd, 65536)
            if not data: break
            out += data
        except OSError: break
_, status = os.waitpid(pid, 0)
sys.stdout.buffer.write(out)
sys.stderr.write('exit=%d' % os.WEXITSTATUS(status))
`;
    const r = spawnSync('python3', ['-c', script, process.execPath, cli], { encoding: 'latin1', timeout: 30000 });
    const out = r.stdout ?? '';
    assert.match(r.stderr, /exit=0/, r.stderr);
    assert.ok(out.includes('\x1b[?1049h'), 'takes the alternate screen');
    assert.ok(out.includes('\x1b[?1049l'), 'gives it back');
    assert.ok(out.includes('\x1b[?25h'), 'shows the cursor again');
    assert.ok((out.match(/\x1b\[\?2026h/g) ?? []).length >= 3, 'draws frames');
    assert.match(out, /triangles/);
  });
  check('naming a format in a terminal prints once and exits', () => {
    const script = `
import os, pty, sys, time, select
pid, fd = pty.fork()
if pid == 0:
    os.execv(sys.argv[1], [sys.argv[1], sys.argv[2], 'torus', '-f', 'text', '-w', '40'])
out = b''
end = time.time() + 10
while time.time() < end:
    r, _, _ = select.select([fd], [], [], 0.1)
    if r:
        try:
            data = os.read(fd, 65536)
            if not data: break
            out += data
        except OSError: break
_, status = os.waitpid(pid, 0)
sys.stdout.buffer.write(out)
sys.stderr.write('exit=%d' % os.WEXITSTATUS(status))
`;
    const r = spawnSync('python3', ['-c', script, process.execPath, cli], { encoding: 'latin1', timeout: 30000 });
    assert.match(r.stderr, /exit=0/, r.stderr);
    assert.ok(!r.stdout.includes('\x1b[?1049h'), 'no alternate screen');
    assert.ok(r.stdout.replace(/\s/g, '').length > 100, 'the torus as text');
  });
  check('run on its own in a terminal: the splash, the cursor given back, exit 0', () => {
    const script = `
import os, pty, sys, time, select, fcntl, termios, struct
pid, fd = pty.fork()
if pid == 0:
    os.environ['COLORFGBG'] = '15;0'
    os.execv(sys.argv[1], [sys.argv[1], sys.argv[2]])
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 40, 100, 0, 0))
out = b''
end = time.time() + 10
while time.time() < end:
    r, _, _ = select.select([fd], [], [], 0.1)
    if r:
        try:
            data = os.read(fd, 65536)
            if not data: break
            out += data
        except OSError: break
_, status = os.waitpid(pid, 0)
sys.stdout.buffer.write(out)
sys.stderr.write('exit=%d' % os.WEXITSTATUS(status))
`;
    const r = spawnSync('python3', ['-c', script, process.execPath, cli], { encoding: 'utf8', timeout: 30000 });
    assert.match(r.stderr, /exit=0/, r.stderr);
    assert.match(r.stdout, /GET STARTED/);
    assert.match(r.stdout, /asciify-engine --skill/);
    assert.ok(r.stdout.includes('\x1b[?25l') && r.stdout.lastIndexOf('\x1b[?25h') > r.stdout.lastIndexOf('\x1b[?25l'), 'hides the cursor while the mark turns, then shows it');
    assert.ok((r.stdout.match(/\x1b\[\?2026h/g) ?? []).length >= 5, 'the mark turns in place');
  });
  check("a module's reveal gives the cursor back on Ctrl+C", () => {
    fs.writeFileSync(path.join(dir, 'slow.mjs'), `import { reveal } from './splash.mjs';\nawait reveal(process.stdout, { duration: 4000 });\nconsole.log('after');\n`);
    const script = `
import os, pty, sys, time, select
pid, fd = pty.fork()
if pid == 0:
    os.chdir(sys.argv[2])
    os.execv(sys.argv[1], [sys.argv[1], 'slow.mjs'])
out = b''
start = time.time(); sent = False
while time.time() - start < 8:
    r, _, _ = select.select([fd], [], [], 0.05)
    if r:
        try:
            data = os.read(fd, 65536)
            if not data: break
            out += data
        except OSError: break
    if not sent and time.time() - start > 0.8:
        os.write(fd, b'\\x03'); sent = True
_, status = os.waitpid(pid, 0)
sys.stdout.buffer.write(out)
sys.stderr.write('signal=%d' % (os.WTERMSIG(status) if os.WIFSIGNALED(status) else 0))
`;
    const r = spawnSync('python3', ['-c', script, process.execPath, dir], { encoding: 'latin1', timeout: 30000 });
    assert.match(r.stderr, /signal=2/, r.stderr);
    assert.ok(r.stdout.lastIndexOf('\x1b[?25h') > r.stdout.lastIndexOf('\x1b[?25l'), 'the cursor is shown again');
    assert.ok(!r.stdout.includes('after'), 'stopped where it was');
  });
} else console.log('skip terminal view (no python3 pty)');

check('asciicast (.cast) exports animated SVG, GIF and final text frame', () => {
  const castFile = path.join(dir, 'session.cast');
  fs.writeFileSync(castFile, [
    JSON.stringify({ version: 2, width: 32, height: 4, title: 'CLI cast' }),
    JSON.stringify([0.0, 'o', '$ \x1b[32mhi\x1b[0m\r\n']),
    JSON.stringify([0.2, 'o', 'done!\r\n']),
  ].join('\n'));
  const svgOut = path.join(dir, 'session.svg');
  const gifOut = path.join(dir, 'session.gif');
  const txtOut = path.join(dir, 'session.txt');
  const rSvg = run([castFile, '-o', svgOut]);
  assert.equal(rSvg.status, 0, rSvg.stderr);
  const svg = fs.readFileSync(svgOut, 'utf8');
  assert.ok(svg.startsWith('<svg ') && svg.includes('@keyframes f0') && svg.includes('done!'));
  const rGif = run([castFile, '-o', gifOut]);
  assert.equal(rGif.status, 0, rGif.stderr);
  assert.equal(fs.readFileSync(gifOut).subarray(0, 6).toString('ascii'), 'GIF89a');
  const rTxt = run([castFile, '-o', txtOut]);
  assert.equal(rTxt.status, 0, rTxt.stderr);
  assert.match(fs.readFileSync(txtOut, 'utf8'), /\$ hi[\s\S]*done!/);
});

fs.rmSync(dir, { recursive: true, force: true });
if (failures.length) { console.error(`${failures.length} failed`); process.exit(1); }
console.log('CLI checks passed.');
