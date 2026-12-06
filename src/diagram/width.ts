/*
 * How many terminal columns text takes: a CJK character or an emoji takes two, a combining mark or a joiner none. AI-drawn
 * diagrams break on exactly this: a box with an emoji in it is drawn one column too wide on every line that has one.
 */

type Segmenter = { segment(text: string): Iterable<{ segment: string }> };
let segmenter: Segmenter | null | undefined;
// Made on first use, so importing the module does no work.
function segmenterOf(): Segmenter | null {
  if (segmenter !== undefined) return segmenter;
  try {
    const Make = (Intl as unknown as { Segmenter?: new (locale?: string, options?: { granularity: 'grapheme' }) => Segmenter }).Segmenter;
    segmenter = Make ? new Make(undefined, { granularity: 'grapheme' }) : null;
  } catch { segmenter = null; }
  return segmenter;
}

/** The user-perceived characters of a line: an emoji with its modifiers and joiners, a letter with its accents, a flag. */
export function graphemes(text: string): string[] {
  const split = segmenterOf();
  if (split) return Array.from(split.segment(text), part => part.segment);
  // Without Intl.Segmenter: code points, with marks, joiners and variation selectors kept on the character before them.
  const out: string[] = [];
  let joining = false;
  for (const char of text) {
    const glue = /^[\p{M}‍︎️\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}]$/u.test(char);
    if (out.length && (glue || joining)) out[out.length - 1] += char; else out.push(char);
    joining = char === '‍';
  }
  return out;
}

// East Asian Wide and Fullwidth ranges (Unicode 15), outside the emoji, which are tested by property.
const WIDE: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f], [0x231a, 0x231b], [0x2329, 0x232a], [0x23e9, 0x23ec], [0x23f0, 0x23f0], [0x23f3, 0x23f3], [0x25fd, 0x25fe],
  [0x2614, 0x2615], [0x2648, 0x2653], [0x267f, 0x267f], [0x2693, 0x2693], [0x26a1, 0x26a1], [0x26aa, 0x26ab], [0x26bd, 0x26be],
  [0x26c4, 0x26c5], [0x26ce, 0x26ce], [0x26d4, 0x26d4], [0x26ea, 0x26ea], [0x26f2, 0x26f3], [0x26f5, 0x26f5], [0x26fa, 0x26fa],
  [0x26fd, 0x26fd], [0x2705, 0x2705], [0x270a, 0x270b], [0x2728, 0x2728], [0x274c, 0x274c], [0x274e, 0x274e], [0x2753, 0x2755],
  [0x2757, 0x2757], [0x2795, 0x2797], [0x27b0, 0x27b0], [0x27bf, 0x27bf], [0x2b1b, 0x2b1c], [0x2b50, 0x2b50], [0x2b55, 0x2b55],
  [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf], [0xa960, 0xa97f], [0xac00, 0xd7a3],
  [0xf900, 0xfaff], [0xfe10, 0xfe19], [0xfe30, 0xfe6f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x16fe0, 0x16fe4], [0x17000, 0x18cd5],
  [0x1b000, 0x1b2fb], [0x1f004, 0x1f004], [0x1f0cf, 0x1f0cf], [0x1f18e, 0x1f18e], [0x1f191, 0x1f19a], [0x1f200, 0x1f251],
  [0x1f300, 0x1f64f], [0x1f680, 0x1f6ff], [0x1f7e0, 0x1f7eb], [0x1f90c, 0x1f9ff], [0x1fa70, 0x1faff], [0x20000, 0x2fffd], [0x30000, 0x3fffd],
];
function wide(code: number) {
  let lo = 0, hi = WIDE.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, [a, b] = WIDE[mid];
    if (code < a) hi = mid - 1; else if (code > b) lo = mid + 1; else return true;
  }
  return false;
}

/** Columns one grapheme takes in a terminal or a monospace font: 0, 1 or 2. */
export function graphemeWidth(grapheme: string): 0 | 1 | 2 {
  const code = grapheme.codePointAt(0) ?? 0;
  if (code === 0) return 0;
  if (code < 32 || (code >= 0x7f && code < 0xa0)) return 0;
  if (grapheme.length === 1 && code < 0x300) return 1;
  // Emoji drawn as emoji: by default, with the emoji variation selector, as a keycap, or a flag (two regional indicators).
  if (/\p{Emoji_Presentation}/u.test(grapheme) || (/\p{Extended_Pictographic}/u.test(grapheme) && grapheme.includes('️'))) return 2;
  if (grapheme.includes('⃣') || /^\p{Regional_Indicator}{2}$/u.test(grapheme)) return 2;
  if (wide(code)) return 2;
  if (/^[\p{Mn}\p{Me}\p{Cf}]+$/u.test(grapheme)) return 0;
  return 1;
}

/** Columns a line of text takes; for several lines, the widest. */
export function textWidth(text: string): number {
  let most = 0;
  for (const line of text.split('\n')) {
    let width = 0;
    for (const g of graphemes(line)) width += graphemeWidth(g);
    if (width > most) most = width;
  }
  return most;
}

/** `text` padded with spaces to `width` columns: on the right, the left, or both. Wider text is returned as it is. */
export function padTo(text: string, width: number, align: 'left' | 'right' | 'center' = 'left') {
  const room = width - textWidth(text);
  if (room <= 0) return text;
  if (align === 'right') return ' '.repeat(room) + text;
  if (align === 'center') return ' '.repeat(room >> 1) + text + ' '.repeat(room - (room >> 1));
  return text + ' '.repeat(room);
}

/** Words wrapped to `width` columns (a word longer than a line is broken). */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '', used = 0;
    for (const word of paragraph.split(/(\s+)/)) {
      if (!word) continue;
      const w = textWidth(word);
      if (/^\s+$/.test(word)) { if (used && used + w <= width) { line += word; used += w; } continue; }
      if (used + w <= width) { line += word; used += w; continue; }
      if (used) { out.push(line.trimEnd()); line = ''; used = 0; }
      if (w <= width) { line = word; used = w; continue; }
      for (const g of graphemes(word)) {
        const gw = graphemeWidth(g);
        if (used + gw > width && used) { out.push(line); line = ''; used = 0; }
        line += g; used += gw;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}
