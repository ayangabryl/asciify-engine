import { scenePreset } from './gpu';

/**
 * A black hole: a dark horizon ringed with light, its disk crossing in front and lifted over the top by its own gravity. The
 * centre is empty, for a headline. The pointer is a small well of its own (`cursor: 'gravity'`): the field bends round it.
 */
export const blackhole = scenePreset({
  id: 'blackhole', name: 'Black hole', description: 'A dark horizon ringed with light, its disk turning; the pointer bends the field like a second, smaller well.',
  cellSize: 10, scene: 'blackhole', charset: ' .·:-=+*#%@', hover: 'gravity', middle: false, feather: 0.1,
  tune: () => ({ contrast: 1.15 }),
});
