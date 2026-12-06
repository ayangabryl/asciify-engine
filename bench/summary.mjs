// The headline numbers of a compare.mjs log (and a cli-compare.mjs log) as Markdown, for a CI job summary:
// node bench/summary.mjs renderers.log [cli.log]
import fs from 'node:fs';

const [renderersLog, cliLog] = process.argv.slice(2);
const pictures = new Map();
let current = null;
for (const line of fs.readFileSync(renderersLog, 'utf8').split('\n')) {
  const head = /^(\S.*?) \((\d+)x(\d+)\)$/.exec(line.trimEnd());
  if (head) { current = { text: {}, pixels: {} }; pictures.set(head[1], current); continue; }
  const row = /^ {2}(text|pixels)\s+(.*?)\s+close ([\d.]+)\s+far ([\d.]+)/.exec(line);
  if (row && current) current[row[1]][row[2].trim()] = { close: +row[3], far: +row[4] };
}
const photos = [...pictures].filter(([name]) => /-v1$/.test(name)).map(([, p]) => p);
const out = [`## Renderers on ${photos.length} unseen photos (SSIM close / far)`, '', '| Renderer | Close | Far |', '|---|---|---|'];
const mean = (kind, name, key) => photos.reduce((sum, p) => sum + (p[kind][name]?.[key] ?? 0), 0) / photos.length;
for (const kind of ['text', 'pixels']) {
  const names = Object.keys(photos[0]?.[kind] ?? {}).sort((a, b) => (mean(kind, b, 'close') + mean(kind, b, 'far')) - (mean(kind, a, 'close') + mean(kind, a, 'far')));
  for (const name of names) out.push(`| ${kind === 'pixels' ? '(GPU) ' : ''}${name} | ${mean(kind, name, 'close').toFixed(3)} | ${mean(kind, name, 'far').toFixed(3)} |`);
}
out.push('', '| Engine renderer vs aalib.js | Ahead on both | Behind close | Behind far |', '|---|---|---|---|');
for (const ours of ['asciify-engine headless, shape (measured font)', 'asciify-engine headless, shape', 'asciify-engine imageToAsciiGrid', 'asciify-engine GPU text']) {
  if (!photos[0]?.text[ours]) continue;
  let both = 0, close = 0, far = 0;
  for (const p of photos) {
    const o = p.text[ours], a = p.text['aalib.js'];
    if (!o || !a) continue;
    if (o.close < a.close) close++;
    if (o.far < a.far) far++;
    if (o.close >= a.close && o.far >= a.far) both++;
  }
  out.push(`| ${ours} | ${both} of ${photos.length} | ${close} | ${far} |`);
}
if (cliLog && fs.existsSync(cliLog)) {
  const text = fs.readFileSync(cliLog, 'utf8');
  const table = text.slice(text.indexOf('mean (close / far)'));
  out.push('', '## Command lines', '', '```', table.trim(), '```');
}
console.log(out.join('\n'));
