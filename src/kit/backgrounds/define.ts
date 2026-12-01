import type { BackgroundPreset } from '../background';
import { LETTERS, scenePreset, type ScenePreset } from './gpu';
import { SCATTER_LOOK, simPreset, type SimSpec, type Simulation } from './sim';

const SCATTER_TUNE = SCATTER_LOOK.tune;

/** A simulation you write: the interaction design of a background. See `Simulation` for what it implements. */
export type BackgroundSimulation = Simulation;

type Named = { id: string; name?: string; description?: string; cellSize?: number };
/** A background from one of the field's scenes (or your own `effects` over `scene: 'none'`). */
export type SceneBackgroundSpec = Named & Omit<ScenePreset, 'id' | 'name' | 'description' | 'cellSize' | 'hover' | 'scene'> & Partial<Pick<ScenePreset, 'hover' | 'scene'>>;
/** A background from a simulation of your own: it holds state, so it can answer the pointer and clicks however you design. */
export type SimulationBackgroundSpec = Named & Omit<SimSpec, 'id' | 'name' | 'description' | 'cellSize' | 'create' | 'charset'> & {
  /** Makes the simulation; `seed` is the same on every visit, so its ambient structure can be too. */
  simulation: (seed: number) => BackgroundSimulation;
  /** Characters from empty to dense, or the letters each cell picks from. Default: letters and digits. */
  charset?: string;
};
/** What `defineBackground` takes. */
export type BackgroundSpec = SceneBackgroundSpec | SimulationBackgroundSpec;

/**
 * Your own background preset, built the way the curated ones are. Give it a `scene` (one of the field's, or `'none'` with
 * your own `effects` in `tune`) for motion from a formula, or a `simulation` for motion with memory that answers the pointer
 * and clicks as you design: both kinds take every background option (palette, speed, cellSize, charset, texture, mark,
 * cursor, tap, clear), follow the theme, hold still under reduced motion, pause off screen and draw on the CPU where there
 * is no GPU. The result works wherever a built-in does: `background(el, { preset })`, `setPreset`,
 * `mountBackground(el, config, { presets })` and `<asciify-background>`.
 *
 * ```ts
 * const brandWave = defineBackground({ id: 'brandWave', scene: 'swell', charset: ' .:acme', hover: 'lantern' });
 *
 * const sparks = defineBackground({
 *   id: 'sparks',
 *   simulation: () => {
 *     let cols = 0, rows = 0, heat = new Float32Array(0);
 *     return {
 *       resize(c, r) { cols = c; rows = r; heat = new Float32Array(c * r); },
 *       move(x, y) { heat[Math.floor(y) * cols + Math.floor(x)] = 1; },            // the pointer lights a cell
 *       press(x, y) { for (let i = 0; i < heat.length; i++) heat[i] = Math.max(heat[i], 0.5); },   // a click floods the stage
 *       step(dt) { let live = false; for (let i = 0; i < heat.length; i++) { heat[i] *= 1 - dt * 2; live ||= heat[i] > 0.01; } return live; },
 *       render(out) { out.set(heat); },
 *     };
 *   },
 * });
 * ```
 */
export function defineBackground(spec: BackgroundSpec): BackgroundPreset {
  if (!spec || typeof spec.id !== 'string' || !spec.id) throw new TypeError('defineBackground() needs an id.');
  const named = { name: spec.name ?? spec.id, description: spec.description ?? '', cellSize: spec.cellSize ?? ('simulation' in spec ? 10 : 11) };
  if ('simulation' in spec && spec.simulation !== undefined) {
    if (typeof spec.simulation !== 'function') throw new TypeError('defineBackground(): `simulation` is a function that returns the simulation.');
    const { simulation, ...rest } = spec;
    return simPreset({ ...rest, ...named, charset: spec.charset ?? LETTERS, create: simulation, tune: rest.tune ?? SCATTER_TUNE });
  }
  const scene = spec as SceneBackgroundSpec;
  if (typeof scene.charset !== 'string' || !scene.charset) throw new TypeError('defineBackground() needs a charset, or a simulation.');
  return scenePreset({ ...scene, ...named, hover: scene.hover ?? 'lantern', scene: scene.scene ?? 'none' });
}
