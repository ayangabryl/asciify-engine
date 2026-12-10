import { smoothstep } from '../core';
import { fbm, vnoise } from './shared';
import { FIELD_GRAPHITE, RAMP, lettersLook, markOf, scenePreset } from './gpu';
import type { Simulation } from './sim';

interface PulseRing {
  x: number;
  y: number;
  age: number;
}

/**
 * Domain-warped topographic elevation contours: terraced isolines + heavier every-4th index contour.
 * Responds to cursor elevation bending and click seismic waves while honoring every palette, charset,
 * mark, clear zone, and optional audio/BPM setting.
 */
export class TopographicSim implements Simulation {
  cols = 0;
  rows = 0;
  t = 0;
  private px = -1;
  private py = -1;
  private ptrStrength = 0;
  private ptrTarget = 0;
  private rings: PulseRing[] = [];

  constructor(public seed = 1) {}

  resize(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
  }

  step(dt: number, speed: number) {
    this.t += dt * speed * 0.24;
    this.ptrStrength += (this.ptrTarget - this.ptrStrength) * Math.min(1, dt * 8);
    if (this.ptrTarget === 0 && this.ptrStrength < 0.002) this.ptrStrength = 0;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].age += dt * Math.max(0.4, speed);
      if (this.rings[i].age > 2.2) this.rings.splice(i, 1);
    }
    return speed > 0 || this.ptrStrength > 0 || this.rings.length > 0;
  }

  render(out: Float32Array) {
    const { cols, rows, t, seed, px, py, ptrStrength, rings } = this;
    const inv = 1 / Math.max(1, Math.min(cols, rows));
    const aspect = cols / Math.max(1, rows);
    const sOff = seed * 11.7;

    for (let y = 0, idx = 0; y < rows; y++) {
      const ny = (y / Math.max(1, rows)) * 2.35;
      for (let x = 0; x < cols; x++, idx++) {
        const nx = (x / Math.max(1, cols)) * 2.35 * aspect;

        // 2-pass domain warp for sculptural seismic topography
        const wx = vnoise(nx * 0.72 + t * 0.45 + sOff, ny * 0.72 - t * 0.32) * 0.85;
        const wy = vnoise(nx * 0.72 - t * 0.35 + 7.1, ny * 0.72 + t * 0.42 + sOff) * 0.85;
        let elev = fbm(nx + wx, ny + wy) * 1.15;

        // Pointer gently lifts a topographic dome that bends surrounding contour lines
        if (ptrStrength > 0.002) {
          const dx = (x - px) * inv;
          const dy = (y - py) * inv;
          const d2 = dx * dx + dy * dy;
          if (d2 < 0.18) {
            elev += Math.exp(-d2 * 26) * 0.42 * ptrStrength;
          }
        }

        // Click rings send seismic elevation waves bending every contour they cross
        let ringBoost = 0;
        for (let r = 0; r < rings.length; r++) {
          const ring = rings[r];
          const dx = (x - ring.x) * inv;
          const dy = (y - ring.y) * inv;
          const dist = Math.hypot(dx, dy);
          const front = ring.age * 0.62;
          const fade = Math.max(0, 1 - ring.age / 2.2);
          const q = (dist - front) / 0.065;
          const wave = Math.exp(-(q * q)) * fade;
          elev += wave * 0.38;
          ringBoost = Math.max(ringBoost, wave * 0.55);
        }

        // Fine contour isolines + stronger every-4th index contour + gentle terrace fill
        const band = elev * 7.2;
        const frac = band - Math.floor(band);
        const distLine = Math.abs(frac - 0.5) * 2;
        const contour = 1 - smoothstep(0.06, 0.24, distLine);

        const idxBand = elev * 1.8;
        const idxDist = Math.abs(idxBand - Math.floor(idxBand) - 0.5) * 2;
        const indexContour = 1 - smoothstep(0.04, 0.16, idxDist);

        const terrace = smoothstep(0.25, 0.9, elev) * 0.22;
        const v = Math.min(1, terrace + contour * 0.56 + indexContour * 0.34 + ringBoost);
        out[idx] = v;
      }
    }
  }

  move(x: number, y: number) {
    this.px = x;
    this.py = y;
    this.ptrTarget = 1;
  }

  leave() {
    this.ptrTarget = 0;
  }

  press(x: number, y: number) {
    if (this.rings.length >= 4) this.rings.shift();
    this.rings.push({ x, y, age: 0 });
  }
}

/** Domain-warped topographic elevation contours: native GPU Retina scene that adapts to any theme, palette, charset, mark, finish, and clear zone. */
export const topographic = scenePreset({
  id: 'topographic',
  name: 'Topographic',
  description: 'Domain-warped elevation contours that bend around your cursor and ripple on click.',
  cellSize: 10,
  speed: 1,
  scene: 'topographic',
  charset: RAMP,
  hover: 'lantern',
  opacity: 0.72,
  graphite: FIELD_GRAPHITE,
  feather: 0.24,
  tune: (s) =>
    markOf(s, 'glyph') === 'dot'
      ? { contrast: 1.05 }
      : s.texture === 'letters'
        ? lettersLook(s, null)
        : { contrast: 1.08, brightness: -0.02 },
});
