// asciify-engine/react in a real page: React 18 in StrictMode (development, so effects run twice), a real kit component
// whose options change with props, an inline mount function re-rendered many times, and unmounting.
// npm run build && node tests/react-browser.mjs
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const entry = `
import { StrictMode, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useAsciify, Asciify } from ${JSON.stringify(path.join(root, 'dist/react.js'))};
import { odometer, background, halo } from ${JSON.stringify(path.join(root, 'dist/kit.js'))};
window.mounts = 0; window.destroys = 0;
const counted = fn => (el, o) => { window.mounts++; const handle = fn(el, o); const destroy = handle.destroy.bind(handle); handle.destroy = () => { window.destroys++; destroy(); }; return handle; };
const countedOdometer = counted(odometer);
function Figure({ value }) {
  const [ref, handle] = useAsciify(countedOdometer, { value, onRoll: () => {} });
  window.figure = handle;
  return h('span', { ref, style: { display: 'inline-block', font: '32px monospace', minWidth: '200px', minHeight: '40px' } });
}
function Hero({ tick }) {
  // A new arrow every render: must not remount.
  return h(Asciify, { mount: (el, o) => counted(background)(el, o), options: { preset: halo, speed: 0.5 }, style: { position: 'relative', width: '320px', height: '180px' } }, h('h1', null, 'Tick ' + tick));
}
function App() {
  const [value, setValue] = useState(1200), [tick, setTick] = useState(0), [shown, setShown] = useState(true);
  window.app = { setValue, setTick, setShown };
  return shown ? h('div', null, h(Figure, { value }), h(Hero, { tick })) : h('p', null, 'gone');
}
createRoot(document.getElementById('root')).render(h(StrictMode, null, h(App)));
`;
const out = await build({ stdin: { contents: entry, resolveDir: root, loader: 'js' }, bundle: true, format: 'esm', write: false, nodePaths: [path.join(root, 'node_modules')], define: { 'process.env.NODE_ENV': '"development"' }, logLevel: 'error' });
const server = http.createServer((req, res) => {
  if (req.url === '/app.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(out.outputFiles[0].contents); return; }
  res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><meta charset="utf-8"><body style="background:#000;color:#fff"><div id="root"></div><script type="module" src="/app.js"></script>');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const failures = [];
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== undefined ? ` (${detail})` : ''}`); if (!ok) failures.push(name); };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
await page.addInitScript(() => { for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) { const get = proto.getParameter; proto.getParameter = function (p) { const v = get.call(this, p); return typeof v === 'string' && /swiftshader/i.test(v) ? 'ANGLE (Test GPU)' : v; }; } });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.figure && window.mounts >= 2, null, { timeout: 15000 });
  await page.waitForTimeout(800);
  const first = await page.evaluate(() => ({ mounts: window.mounts, destroys: window.destroys, value: window.figure.value, canvases: document.querySelectorAll('canvas').length }));
  check('StrictMode mounts each component and destroys the extra', first.mounts - first.destroys === 2, JSON.stringify(first));
  await page.evaluate(() => window.app.setValue(1300));
  await page.waitForTimeout(300);
  const rolled = await page.evaluate(() => ({ value: window.figure.value, mounts: window.mounts }));
  check('a prop change goes through update(), not a remount', rolled.value === 1300 && rolled.mounts === first.mounts, JSON.stringify(rolled));
  for (let i = 1; i <= 20; i++) await page.evaluate(n => window.app.setTick(n), i);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ mounts: window.mounts, text: document.querySelector('h1').textContent }));
  check('an inline mount function re-rendered 20 times never remounts', after.mounts === first.mounts && after.text === 'Tick 20', JSON.stringify(after));
  await page.evaluate(() => window.app.setShown(false));
  await page.waitForTimeout(500);
  const gone = await page.evaluate(() => ({ mounts: window.mounts, destroys: window.destroys, canvases: document.querySelectorAll('canvas').length }));
  check('unmounting destroys every component and leaves no canvas', gone.mounts === gone.destroys && gone.canvases === 0, JSON.stringify(gone));
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close(); server.close();
}
if (failures.length) { console.error(`${failures.length} failed`); process.exit(1); }
console.log('React checks passed.');
