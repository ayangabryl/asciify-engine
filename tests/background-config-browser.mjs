// Backgrounds as data in a real browser: a JSON config mounts a preset fetched by id, set() swaps configs live, the text-shaped
// clear measures the page itself, your own preset mounts by name, <asciify-background> follows its attributes, and all of it
// runs under a strict Content-Security-Policy (no inline styles, no eval) without a violation.
// npm run build && node tests/background-config-browser.mjs
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/page.css"><body><div id="host"></div><script type="module" src="/page.js"></script>';
const CSS = 'body{margin:0;background:#000;color:#fff}.stage{width:800px;height:400px}h1{margin:0;padding:150px 0 0 300px;font:40px sans-serif;width:200px}';
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:";
const requested = [];
const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Security-Policy', CSP);
  if (req.url === '/page.css') { res.setHeader('Content-Type', 'text/css'); res.end(CSS); return; }
  if (req.url === '/page.js') { res.setHeader('Content-Type', 'text/javascript'); res.end('window.kit = await import("/kit.js");'); return; }
  if (req.url.endsWith('.js')) {
    requested.push(req.url);
    try { res.setHeader('Content-Type', 'text/javascript'); res.end(await fs.readFile(path.join(root, 'dist', req.url))); } catch { res.statusCode = 404; res.end(); }
    return;
  }
  res.setHeader('Content-Type', 'text/html'); res.end(PAGE);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const failures = [];
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== undefined ? ` (${detail})` : ''}`); if (!ok) failures.push(name); };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 900 } });
// Kit components refuse software WebGL to spare the CPU; report SwiftShader under a GPU's name so they draw here.
await page.addInitScript(() => {
  for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
    const get = proto.getParameter;
    proto.getParameter = function (p) { const v = get.call(this, p); return typeof v === 'string' && /swiftshader/i.test(v) ? 'ANGLE (Test GPU)' : v; };
  }
});
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => window.kit);
const before = requested.filter(url => url.includes('/backgrounds/')).length;

const result = await page.evaluate(async () => {
  const kit = window.kit;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms = 15000) => { const end = performance.now() + ms; while (performance.now() < end) { if (await test()) return true; await wait(100); } return false; };
  // Ink coverage of a canvas, whole or within a rect (in the canvas's CSS pixels), from 0 to 1.
  const ink = (canvas, rect) => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const p = document.createElement('canvas'); p.width = w; p.height = h;
    const c = p.getContext('2d'); c.drawImage(canvas, 0, 0, w, h);
    const r = rect ?? { x: 0, y: 0, w, h }, d = c.getImageData(r.x, r.y, r.w, r.h).data;
    let lit = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 24) lit++;
    return lit / (d.length / 4);
  };
  const stage = html => { const el = document.createElement('div'); el.className = 'stage'; el.innerHTML = html ?? ''; document.getElementById('host').appendChild(el); return el; };
  const canvasOf = el => el.querySelector('canvas[data-ascii-kit]');
  const out = {};

  // A config, as it would come from a CMS: JSON, with something to drop.
  const a = stage('<h1>Ship faster</h1>');
  const issues = [];
  const bg = kit.mountBackground(a, '{"preset":"drift","palette":"#ffffff","cellSize":12,"cursor":false,"lazy":false,"colour":"red"}', { onIssues: list => issues.push(...list) });
  out.ready = await bg.ready;
  out.issues = issues.length;
  out.preset = bg.handle?.preset.id;
  out.drew = await until(() => canvasOf(a) && ink(canvasOf(a)) > 0.01);
  out.cellSize = bg.handle?.field?.settings.cellSize;
  out.inkColour = bg.handle?.field?.settings.ink;
  out.config = JSON.stringify(bg.config);

  // Another config, live: a new preset, a brand font and the text-shaped clear the engine measures itself.
  out.swapped = await bg.set({ preset: 'mesh', palette: '#ffffff', cellSize: 8, lazy: false, font: 'Courier New', clear: 'h1', clearShape: 'text', clearPadding: 6, clearSoftness: 10, clearStrength: 1, cursor: false });
  out.swappedPreset = bg.handle?.preset.id;
  out.font = bg.handle?.field?.settings.font;
  const h1 = a.querySelector('h1'), range = document.createRange(); range.selectNodeContents(h1);
  const line = range.getClientRects()[0], box = a.getBoundingClientRect();
  const behind = { x: Math.round(line.left - box.left) + 2, y: Math.round(line.top - box.top) + 2, w: Math.round(line.width) - 4, h: Math.round(line.height) - 4 };
  const away = { x: 20, y: 20, w: 760, h: 100 };
  await wait(700); // the cross-fade
  out.textClear = await until(() => { const c = canvasOf(a); return !!c && ink(c, away) > 0.02 && ink(c, behind) < ink(c, away) * 0.25; });
  out.behind = canvasOf(a) ? ink(canvasOf(a), behind).toFixed(3) : 'none';
  out.away = canvasOf(a) ? ink(canvasOf(a), away).toFixed(3) : 'none';
  out.canvases = a.querySelectorAll('canvas[data-ascii-kit]').length;
  bg.destroy();
  out.restored = !canvasOf(a) && a.style.position === '' && a.style.isolation === '';

  // Your own preset, by name.
  const brandWave = kit.defineBackground({ id: 'brandWave', scene: 'swell', charset: ' .:acme', cellSize: 12, graphite: { light: '#ffffff', dark: '#ffffff' }, middle: false });
  const b = stage();
  const own = kit.mountBackground(b, { preset: 'brandWave', lazy: false }, { presets: { brandWave } });
  out.ownReady = await own.ready;
  out.ownDrew = await until(() => canvasOf(b) && ink(canvasOf(b)) > 0.01);
  out.ownCharset = own.handle?.field?.settings.charset;
  own.destroy();

  // The element: plain before it is defined, then a background from its attributes, following them.
  document.getElementById('host').insertAdjacentHTML('beforeend', '<asciify-background id="el" class="stage" preset="halo" palette="#ffffff" cell-size="10" lazy="false"><h1 id="over">Over</h1></asciify-background>');
  const el = document.getElementById('el');
  out.plain = !canvasOf(el) && !!document.getElementById('over');
  out.defined = kit.defineAsciifyBackground();
  out.again = kit.defineAsciifyBackground();
  out.elReady = await el.ready;
  out.elDisplay = getComputedStyle(el).display;
  out.elDrew = await until(() => canvasOf(el) && ink(canvasOf(el)) > 0.005);
  out.elPreset = el.handle?.preset.id;
  out.elCell = el.handle?.field?.settings.cellSize;
  el.setAttribute('cell-size', '16');
  out.elFollowed = await until(() => el.handle?.field?.settings.cellSize === 16, 3000);
  el.setAttribute('preset', 'contour');
  out.elSwapped = await until(() => el.handle?.preset.id === 'contour', 5000);
  el.config = { speed: 0 };
  out.elProperty = await until(() => el.handle?.field?.settings.speed === 0, 3000);
  const over = document.getElementById('over').getBoundingClientRect();
  out.childOnTop = document.elementFromPoint(over.left + 5, over.top + 5)?.id;
  let heard = [];
  el.addEventListener('issues', event => { heard = event.detail; });
  el.setAttribute('preset', 'nope');
  out.elIssue = await until(() => heard.length === 1, 3000);
  out.elKept = el.handle?.preset.id;
  const handle = el.handle;
  document.getElementById('host').prepend(el);
  await wait(50);
  out.keptOnMove = el.handle === handle;
  el.remove();
  await wait(50);
  out.goneOnRemove = el.handle === null && !canvasOf(el);
  return out;
});

const loaded = [...new Set(requested.filter(url => url.includes('/backgrounds/')))].map(url => url.replace(/.*\/backgrounds\/|\.js$/g, '')).sort();
check('no preset is fetched until a config names it', before === 0, before);
check('only the presets the configs named were fetched', loaded.join() === 'contour,drift,halo,mesh', loaded.join());
check('a JSON config mounts its preset', result.ready === true && result.preset === 'drift' && result.drew, `${result.preset}`);
check('what it dropped is reported', result.issues === 1, result.issues);
check('options reach the field', result.cellSize === 12 && /^#?f{6}$|255/i.test(String(result.inkColour)), `${result.cellSize} ${result.inkColour}`);
check('the normalised config reads back', result.config === '{"preset":"drift","palette":"#ffffff","cellSize":12,"cursor":false,"lazy":false}', result.config);
check('set() swaps to another preset and font', result.swapped === true && result.swappedPreset === 'mesh' && /Courier/.test(String(result.font)), `${result.swappedPreset} ${result.font}`);
check('the text-shaped clear quiets the field behind the headline', result.textClear, `behind ${result.behind}, away ${result.away}`);
check('one canvas after the cross-fade', result.canvases === 1, result.canvases);
check('destroy restores the element', result.restored);
check('your own preset mounts by name', result.ownReady === true && result.ownDrew && String(result.ownCharset).includes('acme'), result.ownCharset);
check('<asciify-background> is plain content until defined', result.plain && result.defined === true && result.again === true);
check('<asciify-background> draws from its attributes', result.elReady === true && result.elDrew && result.elPreset === 'halo' && result.elCell === 10 && result.elDisplay === 'block', `${result.elPreset} ${result.elCell} ${result.elDisplay}`);
check('<asciify-background> follows attribute and property changes', result.elFollowed && result.elSwapped && result.elProperty);
check('<asciify-background> keeps its children on top', result.childOnTop === 'over', result.childOnTop);
check('<asciify-background> reports an unknown preset and keeps the last one', result.elIssue && result.elKept === 'contour', result.elKept);
check('<asciify-background> survives a move and goes when removed', result.keptOnMove && result.goneOnRemove);
check('no errors and no CSP violations', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
server.close();
if (failures.length) { console.error(`\n${failures.length} failed`); process.exit(1); }
console.log('\nall passed');
