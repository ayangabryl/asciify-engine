import { smoothstep } from '../core';
import { FIELD_GRAPHITE, RAMP, lettersLook, markOf, scenePreset } from './gpu';
import type { Simulation } from './sim';

interface OrbitalStamp {
  x: number;
  y: number;
  age: number;
}

/**
 * Kinetic 45° analog halftone moiré orbitals: two gently orbiting concentric ring fields
 * producing tactile editorial print interference in the page's own ink (or any palette/charset).
 */
export class ZineSim implements Simulation {
  cols = 0;
  rows = 0;
  t = 0;
  private px = 0.5;
  private py = 0.5;
  private ptrStrength = 0;
  private ptrTarget = 0;
  private stamps: OrbitalStamp[] = [];

  constructor(public seed = 1) {}

  resize(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
  }

  step(dt: number, speed: number) {
    this.t += dt * speed * 0.55;
    this.ptrStrength += (this.ptrTarget - this.ptrStrength) * Math.min(1, dt * 6);
    if (this.ptrTarget === 0 && this.ptrStrength < 0.002) this.ptrStrength = 0;
    for (let i = this.stamps.length - 1; i >= 0; i--) {
      this.stamps[i].age += dt * Math.max(0.4, speed);
      if (this.stamps[i].age > 2.4) this.stamps.splice(i, 1);
    }
    return speed > 0 || this.ptrStrength > 0 || this.stamps.length > 0;
  }

  render(out: Float32Array) {
    const { cols, rows, t, seed, px, py, ptrStrength, stamps } = this;
    const aspect = cols / Math.max(1, rows);
    const s = seed * 1.9;

    // Two drifting orbital focal points; cursor softly guides orbital A when hovering
    const baseAx = 0.36 + Math.cos(t * 0.42 + s) * 0.16;
    const baseAy = 0.46 + Math.sin(t * 0.34 + s) * 0.18;
    const ax = baseAx + (px - baseAx) * ptrStrength * 0.65;
    const ay = baseAy + (py - baseAy) * ptrStrength * 0.65;

    const bx = 0.64 + Math.sin(t * 0.31 + s * 1.7) * 0.18;
    const by = 0.54 + Math.cos(t * 0.39 + s * 1.3) * 0.16;

    // 45-degree rotated halftone modulation
    const cos45 = 0.70710678;

    for (let y = 0, idx = 0; y < rows; y++) {
      const ny = y / Math.max(1, rows);
      for (let x = 0; x < cols; x++, idx++) {
        const nx = x / Math.max(1, cols);

        const dA = Math.hypot((nx - ax) * aspect, ny - ay);
        const dB = Math.hypot((nx - bx) * aspect, ny - by);

        const ringA = 0.5 + 0.5 * Math.cos(dA * 22.0 - t * 1.8);
        const ringB = 0.5 + 0.5 * Math.cos(dB * 18.5 + t * 1.35);

        // Editorial moiré exclusion beat between the two concentric ring grids
        const moire = Math.abs(ringA - ringB);
        const carrier = (ringA * 0.55 + ringB * 0.45) * 0.45 + moire * 0.62;

        // Subtle 45° diagonal screen texture accent
        const rx = (nx * aspect) * cos45 - ny * cos45;
        const ry = (nx * aspect) * cos45 + ny * cos45;
        const screen = 0.88 + 0.12 * Math.cos(rx * 38.0) * Math.cos(ry * 38.0);

        let pulse = 0;
        for (let k = 0; k < stamps.length; k++) {
          const st = stamps[k];
          const ds = Math.hypot((nx - st.x) * aspect, ny - st.y);
          const front = st.age * 0.52;
          const fade = Math.max(0, 1 - st.age / 2.4);
          const q = (ds - front) / 0.075;
          pulse = Math.max(pulse, Math.exp(-(q * q)) * fade * 0.65);
        }

        // Restrained tonal envelope so dark/light themes keep crisp contrast and clean negative space
        const v = smoothstep(0.18, 0.92, carrier * screen) * 0.78 + pulse;
        out[idx] = v > 1 ? 1 : v;
      }
    }
  }

  move(x: number, y: number) {
    if (!this.cols || !this.rows) return;
    this.px = x / this.cols;
    this.py = y / this.rows;
    this.ptrTarget = 1;
  }

  leave() {
    this.ptrTarget = 0;
  }

  press(x: number, y: number) {
    if (!this.cols || !this.rows) return;
    if (this.stamps.length >= 4) this.stamps.shift();
    this.stamps.push({ x: x / this.cols, y: y / this.rows, age: 0 });
  }
}

/** Kinetic 45° halftone moiré orbitals: native GPU Retina scene that adapts to any theme, palette, charset, mark, finish, and clear zone. */
export const zine = scenePreset({
  id: 'zine',
  name: 'Zine',
  description: 'Kinetic 45° halftone moiré orbitals in dots or any character set.',
  cellSize: 10,
  speed: 1,
  scene: 'zine',
  mark: 'dot',
  charset: RAMP,
  hover: 'lantern',
  opacity: 0.64,
  graphite: FIELD_GRAPHITE,
  feather: 0.26,
  tune: (s) =>
    markOf(s, 'dot') === 'dot'
      ? { contrast: 0.92, brightness: -0.06 }
      : s.texture === 'letters'
        ? lettersLook(s, null)
        : { contrast: 0.96, brightness: -0.05 },
});
