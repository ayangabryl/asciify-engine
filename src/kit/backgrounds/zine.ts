import { editorialPreset } from './editorial';

/** Kinetic 45° analog halftone moiré orbitals on archival paper or ink. Supports optional Web Audio or BPM reactivity. */
export const zine = editorialPreset({
  id: 'zine',
  name: 'Zine',
  description: 'Kinetic 45° analog halftone moiré orbitals inspired by editorial print zines.',
  style: 'zine',
  finish: 'halftone',
  defaultPalette: 'editorial-ink',
  cellSize: 10,
  speed: 1,
});
