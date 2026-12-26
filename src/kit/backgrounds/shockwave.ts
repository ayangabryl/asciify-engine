import { simPreset, SCATTER_LOOK, SIM_GRAPHITE } from './sim';
import { Shockwave } from './shockwave-sim';

export { Shockwave };

/** Wind over a field of letters: streaks drift in gusts; a click sends one ring of lit letters out that eases to a stop and breaks up. */
export const shockwave = simPreset({
  id: 'shockwave', name: 'Shockwave', description: 'Wind over a field of letters: streaks drift in gusts and the cursor stirs them; a click sends one ring of lit letters out that eases to a stop and breaks into arcs as it fades.',
  cellSize: 10, charset: SCATTER_LOOK.charset, detail: 1 / 4, graphite: SIM_GRAPHITE, feather: 0.16,
  create: seed => new Shockwave(seed),
  tune: SCATTER_LOOK.tune,
  // Lift subtle resting wind gusts smoothly above the darkroom floor while letting cursor glow & click rings peak to 1.0.
  shaderTone: v => {
    const base = Math.max(0, v - 0.011);
    const wind = Math.min(0.48, base * 12.5);
    const active = Math.max(0, v - 0.052) / 0.948;
    return Math.min(1, wind + active * 0.72);
  },
});
