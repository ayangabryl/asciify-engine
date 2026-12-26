import { simPreset, SCATTER_LOOK, SIM_GRAPHITE } from './sim';
import { Estuary } from './estuary-sim';

export { Estuary };

/** Smoke-soft currents of letters drifting dim; the cursor stirs them and lights the ones it passes, which fade back. */
export const estuary = simPreset({
  id: 'estuary', name: 'Estuary', description: 'Smoke-soft currents of letters drift in the dark; the cursor stirs them and lights the ones it passes, which fade back.',
  cellSize: 10, charset: SCATTER_LOOK.charset, detail: 1 / 4, graphite: SIM_GRAPHITE,
  create: seed => new Estuary(seed),
  tune: SCATTER_LOOK.tune, feather: 0.16,
  // Keep calm water strictly 0 (clean darkroom ground), lift drifting currents to 0.68, and let cursor glow peak to 1.0.
  shaderTone: v => {
    if (v <= 0.018) return 0;
    if (v <= 0.225) return Math.pow((v - 0.018) / 0.207, 0.84) * 0.68;
    return Math.min(1, 0.68 + ((v - 0.225) / 0.725) * 0.32);
  },
});
