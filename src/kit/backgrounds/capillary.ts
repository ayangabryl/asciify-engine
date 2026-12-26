import { simPreset, SCATTER_LOOK, SIM_GRAPHITE } from './sim';
import { Capillary } from './capillary-sim';

export { Capillary };

/** A network of faint veins in letters; the cursor lights the veins it touches and the light runs along them. */
export const capillary = simPreset({
  id: 'capillary', name: 'Capillary', description: 'A faint network of veins in letters; the cursor lights the veins it touches and the light runs along them, and a click sends a wave out along them.',
  cellSize: 10, charset: SCATTER_LOOK.charset, detail: 1 / 4, graphite: SIM_GRAPHITE, feather: 0.16,
  create: seed => new Capillary(seed),
  tune: SCATTER_LOOK.tune,
  // Keep empty tissue strictly 0 (clean darkroom ground), lift resting vascular veins to 0.64, and let pointer/click current blaze to 1.0.
  shaderTone: v => {
    if (v <= 0.005) return 0;
    if (v <= 0.17) return Math.pow((v - 0.005) / 0.165, 0.78) * 0.64;
    return Math.min(1, 0.64 + ((v - 0.17) / 0.83) * 0.36);
  },
});
