// Backgrounds with no hardware graphics, in a real browser: Chromium here draws WebGL on the CPU (SwiftShader), which the kit
// treats as no GPU. Every curated preset then draws on a 2D canvas instead: it shows ink, keeps the headline clear, moves,
// answers the pointer where it is a simulation, holds still under reduced motion, steps aside for a poster or when turned
// off, and costs the page little. Prints the main-thread time of a full-screen background.
// npm run build && node tests/background-cpu-browser.mjs
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const IDS = ['swell', 'drift', 'halo', 'caustics', 'contour', 'ripple', 'mesh', 'interference', 'constellation', 'blackhole', 'cascade', 'wordField', 'fluid', 'estuary', 'capillary', 'shockwave'];
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/page.css"><body><script type="module" src="/page.js"></script>';
const CSS = 'body{margin:0;background:#000;color:#fff}.s{position:relative;width:420px;height:250px}.s h3{position:absolute;left:120px;top:100px;width:180px;height:50px;margin:0}.full{position:fixed;inset:0}';
const server = http.createServer(async (req, res) => {
  // The CPU path runs under a strict policy too.
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:");
  if (req.url === '/page.css') { res.setHeader('Content-Type', 'text/css'); res.end(CSS); return; }
  if (req.url === '/page.js') { res.setHeader('Content-Type', 'text/javascript'); res.end('window.kit = await import("/kit.js"); window.field = await import("/field.js");'); return; }
  if (req.url.endsWith('.js')) { try { res.setHeader('Content-Type', 'text/javascript'); res.end(await fs.readFile(path.join(root, 'dist', req.url))); } catch { res.statusCode = 404; res.end(); } return; }
  res.setHeader('Content-Type', 'text/html'); res.end(PAGE);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const failures = [];
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== undefined ? ` (${detail})` : ''}`); if (!ok) failures.push(name); };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async (options = {}) => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, ...options });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.kit && window.field);
  await page.evaluate(() => {
    window.wait = ms => new Promise(r => setTimeout(r, ms));
    // Share of a canvas (or of a rect of it, in CSS px) that holds ink, and a small fingerprint of the picture.
    window.ink = (canvas, rect) => {
      const k = canvas.width / canvas.clientWidth, r = rect ?? { x: 0, y: 0, w: canvas.clientWidth, h: canvas.clientHeight };
      const d = canvas.getContext('2d').getImageData(Math.round(r.x * k), Math.round(r.y * k), Math.max(1, Math.round(r.w * k)), Math.max(1, Math.round(r.h * k))).data;
      let lit = 0, sum = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] > 12) lit++; sum = (sum + d[i] * ((i >> 2) % 97 + 1)) % 1e9; }
      return { share: lit / (d.length / 4), print: sum };
    };
    window.stage = (cls = 's') => { const el = document.createElement('div'); el.className = cls; el.innerHTML = '<h3>Headline</h3>'; document.body.appendChild(el); return el; };
  });
  return { page, errors };
};

{
  const { page, errors } = await open();
  const tier = await page.evaluate(() => window.field.glyphFieldTier());
  check('this browser has no hardware graphics', tier !== 'gpu', tier);
  const result = await page.evaluate(async ids => {
    const out = {};
    for (const id of ids) {
      const el = window.stage(), headline = el.querySelector('h3');
      const bg = window.kit.background(el, { preset: window.kit[id], lazy: false, palette: '#ffffff', clear: headline });
      await window.wait(700);
      const canvas = el.querySelector('canvas[data-ascii-cpu]');
      const one = { supported: bg.supported, field: bg.field === null, canvas: !!canvas };
      if (canvas) {
        const first = window.ink(canvas);
        one.share = first.share;
        one.behind = window.ink(canvas, { x: 130, y: 105, w: 160, h: 40 }).share;
        one.around = window.ink(canvas, { x: 0, y: 0, w: 420, h: 60 }).share + window.ink(canvas, { x: 0, y: 190, w: 420, h: 60 }).share;
        // A simulation rests until the pointer wakes it: stir it, then look again.
        const box = el.getBoundingClientRect();
        for (let i = 0; i < 10; i++) { el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: box.left + 30 + i * 30, clientY: box.top + 200 - i * 4 })); await window.wait(30); }
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: box.left + 340, clientY: box.top + 60 }));
        await window.wait(900);
        one.moved = window.ink(canvas).print !== first.print;
      }
      bg.destroy();
      one.restored = !el.querySelector('canvas') && el.style.isolation === '';
      el.remove();
      out[id] = one;
    }
    // A scene answers a click with a ring, inside its quiet middle too; `tap: false` leaves it alone.
    for (const [name, tap] of [['ring', undefined], ['noRing', false]]) {
      const el = window.stage();
      el.querySelector('h3').remove();
      window.kit.background(el, { preset: window.kit.mesh, lazy: false, palette: '#ffffff', speed: 0, ...(tap === false ? { tap } : {}) });
      await window.wait(500);
      const canvas = el.querySelector('canvas[data-ascii-cpu]'), middle = { x: 150, y: 80, w: 120, h: 90 }, before = window.ink(canvas, middle).share, box = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: box.left + 210, clientY: box.top + 125 }));
      await window.wait(450);
      out[name] = window.ink(canvas, middle).share - before;
      el.remove();
    }
    // Turned off, or with a poster: the element is left alone (the poster shows in its place).
    const off = window.stage(), a = window.kit.background(off, { preset: window.kit.drift, lazy: false, cpuFallback: false });
    out.off = !a.supported && !off.querySelector('canvas');
    // As data, too.
    const data = window.stage(), b = window.kit.mountBackground(data, { preset: 'halo', lazy: false });
    out.config = await b.ready && !!data.querySelector('canvas[data-ascii-cpu]');
    const none = window.stage(), c = window.kit.mountBackground(none, { preset: 'halo', lazy: false, cpuFallback: false });
    out.configOff = (await c.ready) === false && !none.querySelector('canvas');
    return out;
  }, IDS);
  for (const id of IDS) {
    const r = result[id];
    check(`${id}: draws on the CPU`, r.supported && r.field && r.canvas && r.share > 0.002, `ink ${(r.share * 100).toFixed(1)} %`);
    check(`${id}: keeps the headline clearer than the rest`, r.behind <= r.around * 0.5 + 0.002, `behind ${(r.behind * 100).toFixed(1)} %, around ${(r.around * 50).toFixed(1)} %`);
    check(`${id}: moves, and gives the element back`, r.moved && r.restored);
  }
  check('a scene answers a click with a ring, and tap: false leaves it alone', result.ring > 0.01 && result.noRing <= 0.001, `ink +${(result.ring * 100).toFixed(1)} %, +${(result.noRing * 100).toFixed(1)} %`);
  check('cpuFallback: false leaves the element alone', result.off);
  check('a config mounts on the CPU, and can turn it off', result.config && result.configOff);
  check('no errors and no CSP violations', errors.length === 0, errors.slice(0, 2).join(' | '));
  await page.close();
}

{
  // Reduced motion: one composed frame, then nothing.
  const { page } = await open({ reducedMotion: 'reduce' });
  const still = await page.evaluate(async () => {
    const el = window.stage();
    window.kit.background(el, { preset: window.kit.mesh, lazy: false, palette: '#ffffff' });
    await window.wait(500);
    const canvas = el.querySelector('canvas[data-ascii-cpu]'), a = window.ink(canvas);
    await window.wait(900);
    return { share: a.share, same: window.ink(canvas).print === a.print };
  });
  check('reduced motion holds one composed frame', still.share > 0.002 && still.same, `ink ${(still.share * 100).toFixed(1)} %`);
  await page.close();
}

{
  // What a full-screen background costs the page's main thread: the time inside its frames, over three seconds.
  for (const id of ['drift', 'constellation', 'shockwave']) {
    const { page } = await open();
    const cost = await page.evaluate(async id => {
      let busy = 0, frames = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = fn => raf(t => { const a = performance.now(); fn(t); const d = performance.now() - a; if (d > 0.3) { busy += d; frames++; } });
      const el = window.stage('full');
      window.kit.background(el, { preset: window.kit[id], lazy: false });
      await window.wait(800);
      busy = 0; frames = 0;
      await window.wait(3000);
      return { perFrame: busy / Math.max(1, frames), share: busy / 3000, fps: frames / 3 };
    }, id);
    console.log(`     ${id}, 1920 by 1080: ${cost.perFrame.toFixed(1)} ms a frame, ${cost.fps.toFixed(0)} frames a second, ${(cost.share * 100).toFixed(0)} % of the main thread`);
    check(`${id}: a full-screen background leaves most of the main thread free`, cost.share < 0.35, `${(cost.share * 100).toFixed(0)} %`);
    await page.close();
  }
}

await browser.close();
server.close();
if (failures.length) { console.error(`\n${failures.length} failed`); process.exit(1); }
console.log('\nall passed');
