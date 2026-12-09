import { smoothstep } from '../core';
import { fbm, vnoise } from './shared';
import { FIELD_GRAPHITE, RAMP, lettersLook, markOf } from './gpu';
import { simPreset, type Simulation } from './sim';

interface FoldWave {
  x: number;
  y: number;
  age: number;
}

/**
 * Nested fluid ribbon folds with crisp contour crests and clean negative space between bands.
 * Fully theme-, palette-, charset-, mark-, clear-zone-, and audio/BPM-flexible.
 */
export class RibbonSim implements Simulation {
  cols = 0;
  rows = 0;
  t = 0;
  private px = -1;
  private py = -1;
  private vx = 0;
  private vy = 0;
  private ptrStrength = 0;
  private ptrTarget = 0;
  private waves: FoldWave[] = [];

  constructor(public seed = 1) {}

  resize(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
  }

  step(dt: number, speed: number) {
    this.t += dt * speed * 0.42;
    this.ptrStrength += (this.ptrTarget - this.ptrStrength) * Math.min(1, dt * 7);
    this.vx *= Math.exp(-dt * 4);
    this.vy *= Math.exp(-dt * 4);
    if (this.ptrTarget === 0 && this.ptrStrength < 0.002) this.ptrStrength = 0;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      this.waves[i].age += dt * Math.max(0.4, speed);
      if (this.waves[i].age > 2.0) this.waves.splice(i, 1);
    }
    return speed > 0 || this.ptrStrength > 0 || this.waves.length > 0;
  }

  render(out: Float32Array) {
    const { cols, rows, t, seed, px, py, vx, vy, ptrStrength, waves } = this;
    const inv = 1 / Math.max(1, Math.min(cols, rows));
    const aspect = cols / Math.max(1, rows);
    const sOff = seed * 17.3;

    for (let y = 0, idx = 0; y < rows; y++) {
      const v = (y / Math.max(1, rows)) * 2 - 1;
      for (let x = 0; x < cols; x++, idx++) {
        let u = ((x / Math.max(1, cols)) * 2 - 1) * aspect;
        let vv = v;

        if (ptrStrength > 0.002) {
          const dx = (x - px) * inv;
          const dy = (y - py) * inv;
          const d2 = dx * dx + dy * dy;
          if (d2 < 0.24) {
            const k = Math.exp(-d2 * 18) * ptrStrength;
            u -= vx * 0.015 * k + dx * 0.22 * k;
            vv -= vy * 0.015 * k + dy * 0.22 * k;
          }
        }

        let shock = 0;
        for (let w = 0; w < waves.length; w++) {
          const wave = waves[w];
          const dx = (x - wave.x) * inv;
          const dy = (y - wave.y) * inv;
          const dist = Math.hypot(dx, dy);
          const front = wave.age * 0.65;
          const fade = Math.max(0, 1 - wave.age / 2.0);
          const q = (dist - front) / 0.08;
          shock += Math.exp(-(q * q)) * fade;
        }

        // Layered domain-warped ribbons
        const qx = fbm(u * 0.9 + t * 0.35 + sOff, vv * 0.9 - t * 0.22);
        const qy = fbm(u * 0.9 - t * 0.25 + 4.8, vv * 0.9 + t * 0.31 + sOff);
        const flow = u * 1.45 + vv * 0.85 + qx * 2.2 + qy * 1.6 - t * 0.8 + shock * 1.2;

        const wave1 = Math.sin(flow * 2.8);
        const wave2 = Math.cos((u * 0.9 - vv * 1.3 + qy * 2.4) * 2.4 + t * 0.6);
        const fold = wave1 * 0.65 + wave2 * 0.35;

        // Sharp ribbon crest + silky inner ribbon body + quiet negative space in troughs
        const body = smoothstep(-0.18, 0.72, fold) * 0.52;
        const fc = (fold - 0.62) / 0.16;
        const crest = Math.exp(-(fc * fc)) * 0.56;
        const secondary = (1 - smoothstep(0.0, 0.14, Math.abs(vnoise(u * 2.2 + qx, vv * 2.2 + qy) - 0.5))) * 0.18;

        out[idx] = Math.min(1, body + crest + secondary + shock * 0.42);
      }
    }
  }

  move(x: number, y: number, dx: number, dy: number) {
    this.px = x;
    this.py = y;
    this.vx = Math.max(-18, Math.min(18, this.vx * 0.5 + dx * 0.5));
    this.vy = Math.max(-18, Math.min(18, this.vy * 0.5 + dy * 0.5));
    this.ptrTarget = 1;
  }

  leave() {
    this.ptrTarget = 0;
  }

  press(x: number, y: number) {
    if (this.waves.length >= 4) this.waves.shift();
    this.waves.push({ x, y, age: 0 });
  }
}

/** Sweeping domain-warped liquid ribbon folds: adapts to any theme, palette, charset, mark, clear zone, and optional audio/BPM. */
export const ribbon = simPreset({
  id: 'ribbon',
  name: 'Ribbon',
  description: 'Sweeping liquid ribbon folds with etched crests that curl around your cursor.',
  cellSize: 10,
  speed: 1,
  charset: RAMP,
  opacity: 0.72,
  detail: 1 / 4,
  graphite: FIELD_GRAPHITE,
  feather: 0.24,
  create: (seed) => new RibbonSim(seed),
  tune: (s) =>
    markOf(s, 'glyph') === 'dot'
      ? { contrast: 1.05 }
      : s.texture === 'letters'
        ? lettersLook(s, null)
        : { contrast: 1.06, brightness: -0.04 },
});
