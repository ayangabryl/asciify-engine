import { editorialPreset } from './editorial';

/** Domain-warped 64-level Bayer topographic elevation contours. Supports optional Web Audio or BPM reactivity. */
export const topographic = editorialPreset({
  id: 'topographic',
  name: 'Topographic',
  description: 'Domain-warped seismic elevation contours rendered in zero-banding Bayer 8×8 or ASCII.',
  style: 'topographic',
  finish: 'bayer',
  defaultPalette: 'cyanotype',
  cellSize: 10,
  speed: 1,
});
