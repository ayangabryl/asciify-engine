/**
 * asciify-engine/glyph-net: the learned parts, trained on Colab. `glyphNet`, a character matcher for `toAsciiGrid` and
 * `imageToAsciiGrid` in shape mode, and `autoTone`, contrast, gamma and brightness chosen for a picture. Kept in their own entry so
 * the weights load only where they are used.
 *
 * ```ts
 * import { toAsciiGrid } from 'asciify-engine/headless';
 * import { glyphNet, autoTone } from 'asciify-engine/glyph-net';
 * const grid = toAsciiGrid(pixels, { columns: 120, matcher: glyphNet, ...autoTone(pixels) });
 * ```
 */
import { createGlyphNet } from './headless/glyph-net';
import { GLYPH_NET } from './headless/glyph-net-weights';

export type { AsciiMatcher, AsciiMatcherInput, GlyphNetBundle, GlyphNetLayer } from './headless/glyph-net';
export { createGlyphNet };
/** The trained matcher: pass it as `matcher`. */
export const glyphNet = createGlyphNet(GLYPH_NET);
export { autoTone, toneStats } from './headless/auto-tone';
export type { AutoTone } from './headless/auto-tone';
