/*
 * --relief: flat art (a logo, an icon) given the light a ramp needs. A flat logo is one tone, so it comes out as one
 * character and one colour; here it is lit from its own shape instead, as the Asciify mark is in the splash: bright beside
 * its cut-outs, falling to a quiet tone at its outer edge, with a little light from the top left.
 */

interface Pixels { data: Uint8Array; width: number; height: number }

/** Squared distance to the nearest set cell along one line (Felzenszwalb and Huttenlocher), in place. */
function line(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    if (f[q] === Infinity) continue;
    if (f[v[k]] === Infinity) { v[k] = q; continue; }
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  if (f[v[0]] === Infinity) { d.fill(Infinity, 0, n); return; }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}

/** Distance from every pixel to the nearest pixel where `seed` is set; Infinity when none is. */
function distances(seed: Uint8Array, width: number, height: number): Float64Array {
  const n = Math.max(width, height), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const grid = new Float64Array(width * height);
  for (let i = 0; i < grid.length; i++) grid[i] = seed[i] ? 0 : Infinity;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = grid[y * width + x];
    line(f, height, d, v, z);
    for (let y = 0; y < height; y++) grid[y * width + x] = d[y];
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) f[x] = grid[y * width + x];
    line(f, width, d, v, z);
    for (let x = 0; x < width; x++) grid[y * width + x] = Math.sqrt(d[x]);
  }
  return grid;
}

/** The picture at most `limit` pixels on its long side, averaged down. */
function shrink(p: Pixels, limit: number): Pixels {
  const k = Math.max(1, Math.ceil(Math.max(p.width, p.height) / limit));
  if (k === 1) return p;
  const width = Math.floor(p.width / k), height = Math.floor(p.height / k), data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sum = [0, 0, 0, 0];
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      const at = ((y * k + j) * p.width + x * k + i) * 4, a = p.data[at + 3];
      sum[0] += p.data[at] * a; sum[1] += p.data[at + 1] * a; sum[2] += p.data[at + 2] * a; sum[3] += a;
    }
    const at = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) data[at + c] = sum[3] ? Math.round(sum[c] / sum[3]) : 0;
    data[at + 3] = Math.round(sum[3] / (k * k));
  }
  return { data, width, height };
}

/** The art lit from its shape, as RGBA: transparent where the art is not. `light` lights it for a light ground. */
export function relief<T extends Pixels & { channels?: 1 | 3 | 4 }>(picture: T, light: boolean): T {
  const rgba = picture.channels === 1 || picture.channels === 3 ? toRgba(picture, picture.channels) : picture;
  const p = shrink(rgba, 640), { width, height, data } = p, count = width * height;
  // What is the art: the opaque part of a picture with transparency, or whatever differs from the colour around its border.
  let clear = 0;
  for (let i = 0; i < count; i++) if (data[i * 4 + 3] < 128) clear++;
  const inside = new Uint8Array(count);
  if (clear > count * 0.02) for (let i = 0; i < count; i++) inside[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  else {
    const border: number[][] = [];
    for (let x = 0; x < width; x++) border.push([0, x], [height - 1, x]);
    for (let y = 0; y < height; y++) border.push([y, 0], [y, width - 1]);
    const ground = [0, 1, 2].map(c => border.map(([y, x]) => data[(y * width + x) * 4 + c]).sort((a, b) => a - b)[border.length >> 1]);
    for (let i = 0; i < count; i++) inside[i] = Math.hypot(data[i * 4] - ground[0], data[i * 4 + 1] - ground[1], data[i * 4 + 2] - ground[2]) > 48 ? 1 : 0;
  }
  // Outside is the ground reached from the border; any other ground is a cut-out.
  const outside = new Uint8Array(count), queue = new Int32Array(count);
  let head = 0, tail = 0;
  const visit = (i: number) => { if (!inside[i] && !outside[i]) { outside[i] = 1; queue[tail++] = i; } };
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (head < tail) {
    const i = queue[head++], x = i % width;
    if (x > 0) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i < count - width) visit(i + width);
  }
  const cuts = new Uint8Array(count);
  for (let i = 0; i < count; i++) cuts[i] = !inside[i] && !outside[i] ? 1 : 0;
  const fromEdge = distances(outside, width, height), fromCut = distances(cuts, width, height);
  // Measured in hundredths of the art's own size, as the mark is drawn.
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  for (let i = 0; i < count; i++) if (inside[i]) { const x = i % width, y = (i / width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const unit = Math.max(1, Math.max(x1 - x0, y1 - y0)) / 100;
  const out = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    if (!inside[i]) continue;
    const x = (i % width - x0) / unit, y = (((i / width) | 0) - y0) / unit;
    const inset = Math.min(1, fromEdge[i] / unit / 18), soft = inset * inset * (3 - 2 * inset);
    const rim = Number.isFinite(fromCut[i]) ? Math.exp(-fromCut[i] / unit / 7) : 0;
    const shade = Math.min(1, 0.18 + 0.32 * soft + 0.55 * rim + 0.15 * (1 - Math.hypot(x - 15, y - 10) / 130));
    // The art's own hue at full strength, so a dark logo lights as brightly as a pale one; grey stays grey.
    // On a light ground the light is turned over: the brightest parts are the densest, so they are drawn darkest.
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], top = Math.max(r, g, b), grey = top - Math.min(r, g, b) < 24;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(255 * (light ? 1 - shade : shade) * (grey ? 1 : data[i * 4 + c] / Math.max(1, top)));
    out[i * 4 + 3] = 255;
  }
  return { ...picture, data: out, width, height, channels: 4 };
}

function toRgba(p: Pixels, channels: 1 | 3): Pixels {
  const data = new Uint8Array(p.width * p.height * 4);
  for (let i = 0; i < p.width * p.height; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = p.data[i * channels + (channels === 1 ? 0 : c)];
    data[i * 4 + 3] = 255;
  }
  return { data, width: p.width, height: p.height };
}
