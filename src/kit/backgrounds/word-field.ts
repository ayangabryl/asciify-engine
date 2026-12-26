import { markOf, narrow, scenePreset } from './gpu';

/** A word becomes the background, drawn by the GPU with a soft wake. Set it with `text`; `look: { scene: 'orb' }` for the orb. */
export const wordField = scenePreset({
  id: 'field',
  name: 'Field',
  description: 'A word becomes the background, drawn by the GPU with a soft wake.',
  cellSize: 13,
  speed: 1,
  cursor: true,
  scene: 'flow',
  charset: ' .,:-+ASCIIFY',
  hover: 'trail',
  middle: false,
  graphite: { light: '#9a9891', dark: '#7d7b75' },
  letters: null,
  tune: (s, dark) => {
    const isDot = markOf(s, 'glyph') === 'dot';
    return {
      levels: 'auto',
      ...(isDot ? {} : {
        charset: s.charset ?? ' .,:-+' + s.text.replace(/\s+/g, '').toUpperCase(),
        font: '"Geist", Arial, sans-serif',
        fontWeight: 500,
        cellAspect: 0.8,
        glyphScale: 0.76,
      }),
      shade: dark ? (narrow() ? 0.1 : 0.4) : 0,
      // A phone's tall, narrow stage shows only a slice of the flow: finer shapes and a lift on dark keep the word present.
      contrast: 1.1,
      scale: narrow() ? 1.6 : 1,
      brightness: narrow() && dark ? 0.08 : 0,
      fluid: { radius: 0.09, refraction: 0.04, glow: 0.7, dissipation: 1.3 },
      lantern: { radius: 0.13, strength: 0.6, trail: 0.5, follow: 11 },
      trail: { strength: 0.9, radius: 0.4 },
    };
  },
});
