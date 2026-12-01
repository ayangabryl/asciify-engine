import type { FieldScene } from '../../field';

/**
 * The field's generated scenes on the CPU: the cell shader's `generated()` (field/field-shaders.ts) written in JavaScript, one
 * tone per character cell, for visitors whose browser has no hardware graphics. Kept in step with the shader by hand; a scene
 * here should read as the same scene, not match it texel for texel.
 */

const fract = (x: number) => x - Math.floor(x);
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const TAU = 6.2831853;

function hash(x: number, y: number) {
  let px = fract(x * 123.34), py = fract(y * 456.21);
  const d = px * (px + 45.32) + py * (py + 45.32);
  px += d; py += d;
  return fract(px * py);
}
function noise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(ix, iy), hash(ix + 1, iy), ux), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), ux), uy);
}
function fbm(x: number, y: number) {
  let v = 0, a = 0.5;
  for (let i = 0; i < 5; i++) { v += a * noise(x, y); x = x * 2.03 + 1.7; y = y * 2.03 + 9.2; a *= 0.5; }
  return v;
}

export interface SceneGrid {
  cols: number;
  rows: number;
  /** The stage in CSS pixels, and one cell's size in them. */
  width: number;
  height: number;
  cellWidth: number;
  cellHeight: number;
  /** The look's `scale`. */
  scale: number;
}

// Scratch for the scenes that draw lines along a level set: the value at each cell, then its change to the next cell.
let scratch = new Float32Array(0);
const room = (n: number) => (scratch.length >= n ? scratch : (scratch = new Float32Array(n)));
/** |dv/dx| + |dv/dy| between neighbouring cells: the shader's `fwidth`. */
function fwidth(v: Float32Array, at: number, x: number, y: number, cols: number, rows: number) {
  const dx = x + 1 < cols ? v[at + 1] - v[at] : v[at] - v[at - 1];
  const dy = y + 1 < rows ? v[at + cols] - v[at] : v[at] - v[at - cols];
  return Math.max(Math.abs(dx || 0) + Math.abs(dy || 0), 1e-4);
}

/** Writes the scene's tone for every cell, 0 empty to 1 dense, at `time` seconds (already scaled by speed). */
export function sceneTones(scene: FieldScene, out: Float32Array, grid: SceneGrid, time: number): void {
  const { cols, rows, scale } = grid, aspect = grid.width / Math.max(1, grid.height);
  const px = (grid.cellHeight / Math.max(1, grid.height)) * scale;
  const t = time + 40;
  const each = (tone: (px: number, py: number, u: number, v: number, x: number, y: number) => number) => {
    for (let y = 0, k = 0; y < rows; y++) {
      const v = (y + 0.5) / rows, py = (v - 0.5) * scale;
      for (let x = 0; x < cols; x++, k++) {
        const u = (x + 0.5) / cols;
        out[k] = tone((u - 0.5) * aspect * scale, py, u, v, x, y);
      }
    }
  };

  switch (scene) {
    case 'flow': {
      const tt = time * 0.08;
      each((x, y) => {
        const qx = fbm(x * 1.6 + tt, y * 1.6 + tt), qy = fbm(x * 1.6 - tt + 3.1, y * 1.6 - tt + 3.1);
        return smoothstep(0.28, 0.86, fbm(x * 1.8 + qx * 1.6 + tt * 0.6, y * 1.8 + qy * 1.6 - tt * 0.4));
      });
      return;
    }
    case 'orb': {
      const r = 0.36, a = time * 0.25;
      let lx = Math.cos(a) * 0.8, ly = 0.55, lz = Math.sin(a) * 0.6 + 0.6;
      const ll = Math.hypot(lx, ly, lz); lx /= ll; ly /= ll; lz /= ll;
      each((x, y) => {
        const d = Math.hypot(x, y);
        if (d >= r) return Math.exp(-(((d - r) * 9) ** 2)) * 0.35;
        const nz0 = Math.sqrt(r * r - d * d), nl = Math.hypot(x, y, nz0), nx = x / nl, ny = -y / nl, nz = nz0 / nl;
        const diffuse = Math.max(nx * lx + ny * ly + nz * lz, 0), rim = (1 - nz) ** 2.5;
        const lon = Math.atan2(nx, nz) + time * 0.35, lat = Math.asin(clamp(ny, -1, 1));
        return clamp(diffuse * 0.85 + rim * 0.5 + (0.5 + 0.25 * Math.sin(lat * 14) + 0.25 * Math.sin(lon * 6)) * 0.12, 0, 1);
      });
      return;
    }
    case 'drift': {
      const tt = time * 0.045;
      each((x, y) => {
        const qx = x * 1.15, qy = y * 1.15;
        const wx = fbm(qx * 0.7 + tt, qy * 0.7 - tt * 0.7), wy = fbm(qx * 0.7 + 4.3 - tt * 0.8, qy * 0.7 + tt + 1.7);
        return smoothstep(0.36, 0.74, fbm(qx + wx * 1.3 + tt * 0.4, qy + wy * 1.3 + tt * 0.25));
      });
      return;
    }
    case 'swell': {
      each((x, y) => {
        const s = Math.sin(((x * 0.94 + y * 0.33) / 0.95 - time / 9) * TAU);
        const c = Math.sin(((x * 0.6 - y * 0.8) / 0.58 - time / 13) * TAU + s * 0.9);
        const k = Math.sin(((x * -0.29 + y * 0.96) / 0.36 + time / 17) * TAU);
        return smoothstep(0.3, 0.9, 0.5 + 0.5 * (s * 0.5 + c * 0.35 + k * 0.15));
      });
      return;
    }
    case 'caustics': {
      const tt = t * 0.12, n = cols * rows, v = room(n * 2);
      for (let l = 0; l < 2; l++) {
        const sc = 5.4 + l * 2.4, base = l * n;
        for (let y = 0, k = 0; y < rows; y++) {
          const py = ((y + 0.5) / rows - 0.5) * scale;
          for (let x = 0; x < cols; x++, k++) {
            const pxx = ((x + 0.5) / cols - 0.5) * aspect * scale;
            let qx = (l === 0 ? pxx : 0.8 * pxx + 0.6 * py) * sc, qy = (l === 0 ? py : -0.6 * pxx + 0.8 * py) * sc;
            const ox = Math.sin(qy * 0.45 + tt * (1 + l * 0.3)) * 1.3, oy = Math.cos(qx * 0.4 - tt * (0.8 + l * 0.4)) * 1.3;
            qx += ox; qy += oy;
            v[base + k] = Math.sin(qx + 1.4 * Math.sin(qy * 0.7 + tt)) + Math.sin(qy * 1.1 + 1.2 * Math.sin(qx * 0.8 - tt * 1.3)) * 0.9;
          }
        }
      }
      const layer = v.subarray(0, n), other = v.subarray(n, n * 2);
      each((x, y, _u, _v, cx, cy) => {
        const k = cy * cols + cx;
        const wa = fwidth(layer, k, cx, cy, cols, rows), wb = fwidth(other, k, cx, cy, cols, rows);
        const a = (1 - smoothstep(0.2, 1.5, Math.abs(layer[k]) / wa)) * 0.78 + Math.exp(-Math.abs(layer[k]) / (wa * 5)) * 0.16;
        const b = (1 - smoothstep(0.2, 1.5, Math.abs(other[k]) / wb)) * 0.62 + Math.exp(-Math.abs(other[k]) / (wb * 5)) * 0.16;
        const light = Math.max(a, b) + 0.3 * Math.min(a, b);
        return clamp(light * light * (0.85 + 0.15 * Math.sin(tt * 3 + x * 1.7 - y * 1.1)), 0, 0.78);
      });
      return;
    }
    case 'contour': {
      const tt = t * 0.02, n = cols * rows, level = room(n);
      each((x, y, _u, _v, cx, cy) => {
        const qx = x * 1.15 + tt, qy = y * 1.15 - tt * 0.6;
        const h = noise(qx, qy) * 0.62 + noise(qx * 2.07 + 3.1, qy * 2.07 + 3.1) * 0.27 + noise(qx * 4.3 - tt + 7, qy * 4.3 - tt + 7) * 0.11 + 0.08 * Math.sin(tt * 2 + x * 0.8);
        level[cy * cols + cx] = h * 13;
        return 0;
      });
      each((_x, _y, _u, _v, cx, cy) => {
        const at = cy * cols + cx, k = level[at], d = Math.abs(fract(k + 0.5) - 0.5) / fwidth(level, at, cx, cy, cols, rows);
        const major = ((Math.floor(k + 0.5) % 5) + 5) % 5 < 0.5 ? 1 : 0;
        return (1 - smoothstep(0.35, 1.25 - major * 0.25, d)) * mix(0.55, 1, major);
      });
      return;
    }
    case 'aurora': {
      const tt = t * 0.05;
      each((x, y, _u, _v, cx) => {
        let a = 0;
        for (let nn = 0; nn < 3; nn++) {
          const near = nn / 2, xx = x * (1.3 - near * 0.4) + nn * 3.7;
          const hem = -0.28 + near * 0.3 + 0.16 * Math.sin(xx * 1.3 + tt * (0.9 + nn * 0.25) + nn * 2) + 0.045 * Math.sin(xx * 3.4 - tt * 1.5 + nn);
          const d = hem - y;
          const body = d > 0 ? Math.exp(-d / (0.14 + near * 0.26)) * (0.45 + 0.55 * Math.exp(-d / 0.03)) : Math.exp(-d * d / 0.0002);
          const fold = 0.5 + 0.5 * Math.sin(xx * 2.1 + tt * 0.9 + nn * 1.7 + 0.7 * Math.sin(xx * 0.8 - tt * 0.6));
          const ray = mix(hash(cx, nn * 7.1), noise(cx * 0.18 + nn * 9, tt * 0.7 + nn), 0.55);
          const layer = clamp(body * (0.1 + 0.9 * fold * fold) * (0.2 + 0.8 * ray) * (0.4 + near * 0.6) * 4.2, 0, 1);
          a = 1 - (1 - a) * (1 - layer);
        }
        return smoothstep(0.12, 0.9, a);
      });
      return;
    }
    case 'ripple': {
      const g = 0.72;
      each((x, y) => {
        const idx = Math.floor(x / g), idy = Math.floor(y / g);
        let tone = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const cx = idx + i, cy = idy + j, hx = hash(cx, cy), hy = hash(cx + 7.3, cy + 7.3);
          const period = 5 + hx * 5, age = fract((t * 0.3 / period) * 4 + hy);
          const d = Math.hypot(x - (cx + 0.2 + 0.6 * hx) * g, y - (cy + 0.2 + 0.6 * hy) * g), r = age * 0.62;
          const rings = Math.max(0, Math.cos((d - r) * 34)) * Math.exp(-(((d - r) / 0.11) ** 2));
          tone += rings * (1 - age) ** 1.8 * smoothstep(0, 0.06, age) * (0.7 + 0.3 * hx);
        }
        return clamp(tone * 1.25, 0, 1);
      });
      return;
    }
    case 'halo': {
      const rx = Math.min(0.46, aspect * 0.4), ry = Math.min(0.34, (0.36 / Math.max(aspect, 0.01)) * 0.5 + 0.2), k = Math.min(rx, ry), tt = t * 0.07;
      const breathe = 1 + 0.04 * Math.sin(tt * 3.1);
      each((x, y) => {
        const ex = x / rx, ey = y / ry, d = Math.hypot(ex, ey), a = Math.atan2(ey, ex);
        const rays = 0.5 + 0.5 * noise(a * 3.2 + tt, tt * 0.5) * (0.6 + 0.4 * noise(a * 7 - tt * 1.2, 3 + tt * 0.4));
        const s = (d - breathe) * k;
        const rim = Math.exp(-((s / 0.03) ** 2));
        const corona = Math.exp(-Math.max(0, s) / (0.1 + 0.08 * rays)) * smoothstep(-0.04, 0.015, s) * rays * smoothstep(0.36, 0.12, s);
        return clamp(rim * (0.55 + 0.45 * rays) + corona * 0.85, 0, 1);
      });
      return;
    }
    case 'interference': {
      const tt = t * 0.05;
      const ax = -0.3 + 0.12 * Math.sin(tt), ay = 0.07 * Math.cos(tt * 1.3), bx = 0.3 + 0.1 * Math.cos(tt * 0.8), by = -0.06 * Math.sin(tt * 1.1);
      const f = TAU / Math.max(px * 4.6, 0.004);
      each((x, y) => smoothstep(0.7, 2, Math.cos(Math.hypot(x - ax, y - ay) * f) + Math.cos(Math.hypot(x - bx, y - by) * f)));
      return;
    }
    case 'mesh': {
      const tt = t * 0.07, lights: [number, number, number, number][] = [];
      for (let nn = 0; nn < 4; nn++) {
        const f = nn * 1.7, s = 0.3 + 0.07 * Math.sin(tt + f);
        lights.push([0.66 * Math.sin(tt * (0.7 + f * 0.13) + f), 0.34 * Math.cos(tt * (0.9 - f * 0.07) + f * 1.3), s * s, 0.8 - nn * 0.1]);
      }
      each((x, y) => {
        let m = 0;
        for (const [cx, cy, s2, gain] of lights) m += Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / s2) * gain;
        return smoothstep(0.06, 1.1, m);
      });
      return;
    }
    case 'cascade': {
      const ch = 1 / rows;
      each((_x, _y, _u, v, cx) => {
        let tone = 0;
        for (let nn = 0; nn < 3; nn++) for (let kk = 0; kk < 2; kk++) {
          const seed = nn * 13.1 + kk * 41.7;
          if (hash(cx, seed) < 1 - (0.5 - nn * 0.15)) continue;
          const speed = (0.045 + nn * 0.07) * (0.75 + 0.5 * hash(cx, seed + 2)), tail = 0.12 + nn * 0.16;
          const d = fract(t * speed + hash(cx, seed + 5)) * (1 + tail * 2) - tail - v;
          if (d < 0 || d > tail) continue;
          tone = Math.max(tone, d < ch * 1.2 ? 0.55 + nn * 0.22 : 0, (1 - d / tail) ** 1.7 * (0.28 + nn * 0.3));
        }
        return clamp(tone, 0, 1);
      });
      return;
    }
    case 'constellation': {
      const g = 0.23, tt = t * 0.18, lw = Math.max(px / g, 0.02), pts = new Float64Array(18);
      let lastX = NaN, lastY = NaN;
      each((x, y) => {
        const qx = x / g, qy = y / g, idx = Math.floor(qx), idy = Math.floor(qy);
        // The nine points round this cell change only when the cell's lattice square does.
        if (idx !== lastX || idy !== lastY) {
          lastX = idx; lastY = idy;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const cx = idx + i, cy = idy + j, h = hash(cx, cy), k = hash(cx + 3.7, cy + 3.7), at = ((j + 1) * 3 + i + 1) * 2;
            pts[at] = cx + 0.5 + 0.36 * Math.sin(tt * (0.6 + h) + h * 6.28);
            pts[at + 1] = cy + 0.5 + 0.36 * Math.cos(tt * (0.5 + k) + k * 6.28);
          }
        }
        let line = 0, star = 0;
        for (let n = 0; n < 9; n++) {
          const ex = qx - pts[n * 2], ey = qy - pts[n * 2 + 1], d2 = ex * ex + ey * ey, tw = 0.8 + 0.2 * Math.sin(tt * 3 + n * 1.7);
          star = Math.max(star, Math.max(Math.exp(-d2 / (lw * lw * 1.6)), 0.38 * Math.exp(-d2 / (lw * lw * 7))) * tw);
          for (let m = n + 1; m < 9; m++) {
            const bax = pts[m * 2] - pts[n * 2], bay = pts[m * 2 + 1] - pts[n * 2 + 1], len = Math.hypot(bax, bay);
            if (len > 1.35) continue;
            const hh = clamp((ex * bax + ey * bay) / (bax * bax + bay * bay), 0, 1);
            const d = Math.hypot(ex - bax * hh, ey - bay * hh);
            line = Math.max(line, (1 - smoothstep(lw * 0.3, lw * 0.75, d)) * smoothstep(1.35, 0.6, len) * 0.72);
          }
        }
        return clamp(Math.max(line, star), 0, 1);
      });
      return;
    }
    case 'blackhole': {
      const R = Math.min(0.19, aspect * 0.13), tt = t * 0.1;
      each((x, y) => {
        const d = Math.hypot(x, y), qy = y / 0.24, rd = Math.hypot(x, qy), ang = Math.atan2(qy, x);
        const streak = 0.5 + 0.5 * noise(rd * 26, (ang + (tt * 1.3) / (0.3 + rd)) * 2.4);
        const band = smoothstep(R * 1.25, R * 1.75, rd) * (1 - smoothstep(R * 2.5, R * 4.4, rd));
        let disk = band * streak * (0.4 + 0.6 * (0.5 - 0.5 * Math.cos(ang)));
        disk *= 1 - (y >= 0 ? 0 : 1) * (1 - smoothstep(R * 0.98, R * 1.06, d));
        const up = y < 0 ? 1 : 0, kk = up ? 0.82 : 0.5, rl = Math.hypot(x, y / kk), la = Math.atan2(y, x);
        const lens = smoothstep(R * 1.2, R * 1.5, rl) * (1 - smoothstep(R * (up ? 2 : 1.55), R * (up ? 2.7 : 1.9), rl));
        const arc = lens * (0.55 + 0.45 * noise(rl * 24, (la - (tt * 1.2) / (0.3 + rl)) * 2.6)) * (0.4 + 0.6 * (0.5 - (0.5 * x) / Math.max(d, 1e-4))) * (up ? 0.85 : 0.5);
        const photon = Math.exp(-(((d - R * 1.06) / (R * 0.05)) ** 2));
        return clamp(Math.max(Math.max(arc, photon * 0.9) * smoothstep(R * 0.96, R * 1.03, d), disk), 0, 1);
      });
      return;
    }
    default:
      out.fill(0, 0, cols * rows);
  }
}
