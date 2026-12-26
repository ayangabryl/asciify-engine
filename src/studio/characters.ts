import { graphemes, graphemeWidth } from '../diagram/width';

/** Curated ramps (ASCII, blocks, braille, the ocean's fish letters and Japanese kanji), each ordered by measured glyph ink from empty to dense so tone reads evenly.
 *  Use custom text to supply a different alphabet. */
export const CHARACTER_SETS = {
  standard: { label: 'Classic ASCII', chars: ' .:-=+*#%@' },
  asciify: { label: 'Asciify', chars: ' .:-=+YCIFSA#@' },
  minimal: { label: 'Minimal', chars: ' .:+' },
  detailed: { label: 'Detailed', chars: ' .,:;-~=+*xX#%@' },
  letters: { label: 'Letters', chars: ' .liLTYCFSAWM' },
  technical: { label: 'Technical', chars: ' ._:;+/>=][{}*$#@' },
  blocks: { label: 'Tonal blocks', chars: ' ░▒▓█' },
  braille: { label: 'Braille', chars: ' ⠁⠃⠇⡇⣇⣧⣷⣿' },
  fish: { label: 'Fish', chars: " .'-,:;txoSX%#8@" },
  kanji: { label: 'Kanji (Japanese)', chars: ' 一二人小大中日本目田長間語書曜驚霧' },
  // Each ramp below runs from empty to dense by the light its characters give off, measured in Chrome and WebKit.
  bars: { label: 'Bars', chars: ' ▁▂▃▄▅▆▇█' },
  quadrants: { label: 'Quadrants', chars: ' ▗▚▙█' },
  katakana: { label: 'Katakana (half-width)', chars: ' ･ｰﾆﾉﾝｲｼﾘｱﾜﾂﾊｻﾈﾙﾎ' },
  matrix: { label: 'Matrix', chars: ' ･ｰ:1ﾆﾉ7ｲｼﾘ2ｱﾂ5ﾊｻ9ﾈ0ﾎ' },
  dots: { label: 'Dots', chars: ' ·∙•○◎◉●' },
  geometric: { label: 'Geometric', chars: ' ·◦▫△◇○□◎▪▲◆◉●■' },
  math: { label: 'Math', chars: ' ·∶∴÷×≈∞∫±≠≡∑∈⊕∀∇∏' },
  stars: { label: 'Stars', chars: ' ·⋆✧☆✦✶★✷✸✹✺' },
  circuit: { label: 'Circuit', chars: ' ╶┈╌─│═┼╪╫╋╬' },
  numbers: { label: 'Numbers', chars: ' 7132456980' },
  binary: { label: 'Binary', chars: ' 01' },
  bourke: { label: '70 levels (Paul Bourke)', chars: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$" },
  terminal: { label: 'Terminal', chars: ' .-=o#@' },
  dotsSolid: { label: 'Dots (solid)', chars: ' ·∙•●' },
  lines: { label: 'Lines', chars: ' -═╪╬' },
  cross: { label: 'Cross', chars: ' ·+xX#' },
  diagonal: { label: 'Diagonal', chars: ' /╱╳' },
  diamond: { label: 'Diamond', chars: ' ·◇◈◆' },
  mixed: { label: 'Mixed', chars: ' .:+/◇#@' },
  box: { label: 'Box drawing', chars: ' ─│┌┐└┘├┤┬┴┼═║╔╗╚╝╬' },
  photo: { label: 'Photo (24 levels)', chars: ' _.,:;*!/<[j7Jy23A#0DRNB' },
} as const;

export type CharacterSetName = keyof typeof CHARACTER_SETS;

const CHARSET_ALIASES: Record<string, CharacterSetName> = (() => {
  const map: Record<string, CharacterSetName> = {};
  for (const key of Object.keys(CHARACTER_SETS) as CharacterSetName[]) {
    const lower = key.toLowerCase();
    map[lower] = key;
    const kebab = key.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
    map[kebab] = key;
  }
  return map;
})();

/** A named set's characters (exact or case-insensitive key), or your own characters with the empty first step a ramp needs. Undefined for nothing. */
export function resolveCharset(charset: string | undefined): string | undefined {
  if (!charset) return undefined;
  if (Object.prototype.hasOwnProperty.call(CHARACTER_SETS, charset)) return CHARACTER_SETS[charset as CharacterSetName].chars;
  const alias = CHARSET_ALIASES[charset.toLowerCase()];
  if (alias) return CHARACTER_SETS[alias].chars;
  return charset.startsWith(' ') ? charset : ' ' + charset;
}

export const STUDIO_CHARACTER_SETS = CHARACTER_SETS;

const WIDE = /^[\u1100-\u115f\u2e80-\ua4cf\ua960-\ua97c\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6b\uff01-\uff60\uffe0-\uffe6]|^[\u{16fe0}-\u{1b2fb}\u{1f004}-\u{1faff}\u{20000}-\u{3fffd}]|\p{Emoji_Presentation}/u;
/** A full-width glyph (CJK ideographs incl. Extension G, kana, Hangul, full-width forms, or emoji): it fills a square, not a tall cell. */
export const isWideGlyph = (glyph: string) => graphemeWidth(glyph) === 2 || WIDE.test(glyph);
/** True when most visible characters in a charset are full-width (e.g. Kanji or emoji), so cells should default to square aspect. */
export function isWideCharset(chars: string): boolean {
  const visible = graphemes(chars).filter(glyph => glyph.trim());
  return visible.length > 0 && visible.filter(isWideGlyph).length * 2 > visible.length;
}
/** System Japanese faces first, so kanji take their Japanese forms whatever the field's own font. */
export const WIDE_FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", YuGothic, "Noto Sans JP", "Noto Sans CJK JP", Meiryo, sans-serif';
