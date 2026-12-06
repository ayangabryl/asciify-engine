// Firefox, as a visitor runs it: the headless converter and the diagram tools in a page, a glyph field drawing a picture, and a
// kit component mounting and cleaning up, with no page errors. CI runs it on Linux (Playwright's Firefox); macOS may not launch it.
// npm run build && node tests/firefox-smoke.mjs
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { firefox } = createRequire(import.meta.url)('playwright');
const PAGE = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#000;color:#fff}.c{position:relative;width:320px;height:200px;margin:8px}</style>
<body><canvas id="f" style="width:320px;height:200px"></canvas><div class="c" id="k"><button id="b">Save</button></div>
<script type="module">
  window.headless = await import('/headless.js');
  window.diagram = await import('/diagram.js');
  window.field = await import('/field.js');
  window.kit = await import('/kit.js');
  window.ready = true;
</script>`;
const server = http.createServer(async (req, res) => {
  if (req.url.endsWith('.js')) { try { res.setHeader('Content-Type', 'text/javascript'); res.end(await fs.readFile(path.join(root, 'dist', req.url))); } catch { res.statusCode = 404; res.end(); } return; }
  res.setHeader('Content-Type', 'text/html'); res.end(PAGE);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const failures = [];
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== undefined ? ` (${detail})` : ''}`); if (!ok) failures.push(name); };

const browser = await firefox.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
// Kit components refuse software WebGL; report it under a GPU's name so they draw here, as the Chromium suites do.
await page.addInitScript(() => {
  for (const proto of [globalThis.WebGLRenderingContext?.prototype, globalThis.WebGL2RenderingContext?.prototype].filter(Boolean)) {
    const get = proto.getParameter;
    proto.getParameter = function (p) { const v = get.call(this, p); return typeof v === 'string' && /llvmpipe|swiftshader|software|mesa/i.test(v) ? 'ANGLE (Test GPU)' : v; };
  }
});
const errors = []; page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
  const text = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 160; c.height = 100;
    const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 160, 100); g.fillStyle = '#fff'; g.beginPath(); g.arc(80, 50, 35, 0, 7); g.fill();
    const grid = window.headless.toAsciiGrid(g.getImageData(0, 0, 160, 100), { columns: 40 });
    return { rows: grid.lines.length, ink: grid.lines.join('').replace(/ /g, '').length };
  });
  check('headless converts a picture in Firefox', text.rows > 5 && text.ink > 40, JSON.stringify(text));
  const fixed = await page.evaluate(() => window.diagram.fixDiagram('┌────┐\n│ 小明 │\n└────┘').text);
  check('diagram tools measure CJK as Firefox draws them', fixed === '┌──────┐\n│ 小明 │\n└──────┘', JSON.stringify(fixed));
  const field = await page.evaluate(async () => {
    const supported = window.field.isGlyphFieldSupported?.() ?? true;
    if (!supported) return { supported };
    const src = document.createElement('canvas'); src.width = 64; src.height = 40;
    const g = src.getContext('2d'); const grad = g.createLinearGradient(0, 0, 64, 0); grad.addColorStop(0, '#000'); grad.addColorStop(1, '#fff'); g.fillStyle = grad; g.fillRect(0, 0, 64, 40);
    const f = window.field.mountGlyphField(document.getElementById('f'), { source: src, hover: 'none', ink: '#ffffff' });
    await f.ready; f.redraw();
    const read = document.createElement('canvas'); read.width = 64; read.height = 40; const r = read.getContext('2d'); r.drawImage(document.getElementById('f'), 0, 0, 64, 40);
    const d = r.getImageData(0, 0, 64, 40).data; let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
    f.destroy();
    return { supported, lit };
  });
  check('a glyph field draws a picture in Firefox', field.supported === false || field.lit > 20, JSON.stringify(field));
  const kit = await page.evaluate(async () => {
    const button = document.getElementById('b');
    const loading = window.kit.buttonLoading(button);
    loading.start('Saving');
    await new Promise(r => setTimeout(r, 400));
    loading.succeed('Saved');
    await new Promise(r => setTimeout(r, 400));
    const during = document.querySelectorAll('canvas').length;
    loading.destroy();
    await new Promise(r => setTimeout(r, 300));
    return { during, after: document.querySelectorAll('canvas').length, label: button.textContent };
  });
  check('a kit component mounts and cleans up in Firefox', kit.after <= kit.during, JSON.stringify(kit));
  check('no page errors in Firefox', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close(); server.close();
}
if (failures.length) { console.error(`${failures.length} failed`); process.exit(1); }
console.log('Firefox checks passed.');
