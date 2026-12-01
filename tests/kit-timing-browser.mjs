// Kit components' own animation, customised: `timing.speed` holds a component still or changes how fast it plays, `timing.ease`
// changes its curve, and `draw` paints into the source its characters are read from. Checked on components drawn every frame.
// npm run build && node tests/kit-timing-browser.mjs
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const PAGE = '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#000;color:#fff}.c{position:relative;width:240px;height:240px;margin:8px;display:inline-block}</style><body><script type="module">window.kit = await import("/kit.js");</script>';
const server = http.createServer(async (req, res) => {
  if (req.url.endsWith('.js')) { try { res.setHeader('Content-Type', 'text/javascript'); res.end(await fs.readFile(path.join(root, 'dist', req.url))); } catch { res.statusCode = 404; res.end(); } return; }
  res.setHeader('Content-Type', 'text/html'); res.end(PAGE);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const failures = [];
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== undefined ? ` (${detail})` : ''}`); if (!ok) failures.push(name); };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 600 } });
// Kit components refuse software WebGL; report SwiftShader under a GPU's name so they draw here.
await page.addInitScript(() => { for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) { const get = proto.getParameter; proto.getParameter = function (p) { const v = get.call(this, p); return typeof v === 'string' && /swiftshader/i.test(v) ? 'ANGLE (Test GPU)' : v; }; } });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => window.kit);

const result = await page.evaluate(async () => {
  const { statusOrb, thinking } = window.kit;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // A fingerprint of what a component's canvas shows, and how much of it is lit.
  const read = handle => {
    const c = handle.field.canvas, p = document.createElement('canvas'); p.width = 120; p.height = 120;
    const g = p.getContext('2d'); g.drawImage(c, 0, 0, 120, 120);
    const d = g.getImageData(0, 0, 120, 120).data; let sum = 0, lit = 0;
    for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; sum = (sum * 31 + v) % 1e9; if (v > 60) lit++; }
    return { sum, lit: lit / 14400 };
  };
  const box = () => { const el = document.createElement('div'); el.className = 'c'; document.body.appendChild(el); return el; };
  // How much a component's picture changes over a stretch of time: the share of samples that differ.
  const motion = async (h, ms) => { const a = read(h); await wait(ms); const b = read(h); return a.sum !== b.sum; };
  const out = {};

  const normal = box(), frozen = box(), drawn = box();
  // Thinking runs a wave of rolling characters for as long as it thinks: motion to measure.
  // Its label is where the characters roll; the component draws it while it thinks.
  const labelOf = el => { el.innerHTML = '<span style="display:inline-block;font:28px monospace;color:#fff;padding:20px">Thinking</span><p></p>'; return el.firstChild; };
  const la = labelOf(normal), lb = labelOf(frozen);
  const a = thinking(normal.lastChild, { lazy: false, ink: '#ffffff', label: la });
  const b = thinking(frozen.lastChild, { lazy: false, ink: '#ffffff', label: lb, timing: { speed: 0 } });
  const o = statusOrb(box(), { lazy: false, ink: '#ffffff' });
  const c = statusOrb(drawn, { lazy: false, ink: '#ffffff', draw: (frame, draw) => {
    const more = draw();
    frame.pen.fillStyle = '#fff'; frame.pen.fillRect(0, 0, frame.width, frame.height * 0.25);   // a band of your own, in characters
    return more;
  } });
  await wait(1500);
  out.supported = a.supported && b.supported && c.supported && o.supported;
  out.normalMoves = await motion(a, 700);
  out.frozenHolds = !(await motion(b, 700));
  b.update({ timing: { speed: 1 } });
  await wait(300);
  out.unfreezes = await motion(b, 700);
  out.litNormal = read(o).lit; out.litDrawn = read(c).lit;

  // Ease: a component with its own curve mounts and draws (that the curve is used is checked in src/kit/timing.test.ts).
  const eased = box();
  const e = statusOrb(eased, { lazy: false, ink: '#ffffff', timing: { ease: 'steps(2)', speed: 0 } });
  await wait(900);
  out.easeTakes = e.supported;
  for (const handle of [a, b, c, e, o]) handle.destroy();
  return out;
});

check('components draw with timing and draw set', result.supported);
check('a component animates by default', result.normalMoves);
check('timing.speed: 0 holds it still', result.frozenHolds);
check('changing timing.speed takes effect live', result.unfreezes);
check('draw paints into the component, in characters', result.litDrawn > result.litNormal + 0.05, `lit ${(result.litNormal * 100).toFixed(1)} % → ${(result.litDrawn * 100).toFixed(1)} %`);
check('a component with timing.ease draws', result.easeTakes);
check('no errors', errors.length === 0, errors.slice(0, 2).join(' | '));
await browser.close();
server.close();
if (failures.length) { console.error(`\n${failures.length} failed`); process.exit(1); }
console.log('\nall passed');
