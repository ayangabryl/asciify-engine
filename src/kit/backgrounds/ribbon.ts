import { editorialPreset } from './editorial';

/** Liquid folded ribbons with etched ASCII contour highlights. Supports optional Web Audio or BPM reactivity. */
export const ribbon = editorialPreset({
  id: 'ribbon',
  name: 'Ribbon',
  description: 'Nested liquid-ribbon folds with etched ASCII contour highlights at 60 fps.',
  style: 'ribbon',
  finish: 'hybrid',
  defaultPalette: 'cyanotype',
  cellSize: 10,
  speed: 1,
});
