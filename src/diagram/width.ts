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

// East Asian Wide and Fullwidth, exactly as EastAsianWidth.txt lists them in Unicode 17.0 (what Node 25 and current browsers
// segment by). Emoji are tested by property on top: a symbol drawn as an emoji takes two columns with or without this table.
const WIDE: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f], [0x231a, 0x231b], [0x2329, 0x232a], [0x23e9, 0x23ec], [0x23f0, 0x23f0], [0x23f3, 0x23f3],
  [0x25fd, 0x25fe], [0x2614, 0x2615], [0x2630, 0x2637], [0x2648, 0x2653], [0x267f, 0x267f], [0x268a, 0x268f],
  [0x2693, 0x2693], [0x26a1, 0x26a1], [0x26aa, 0x26ab], [0x26bd, 0x26be], [0x26c4, 0x26c5], [0x26ce, 0x26ce],
  [0x26d4, 0x26d4], [0x26ea, 0x26ea], [0x26f2, 0x26f3], [0x26f5, 0x26f5], [0x26fa, 0x26fa], [0x26fd, 0x26fd],
  [0x2705, 0x2705], [0x270a, 0x270b], [0x2728, 0x2728], [0x274c, 0x274c], [0x274e, 0x274e], [0x2753, 0x2755],
  [0x2757, 0x2757], [0x2795, 0x2797], [0x27b0, 0x27b0], [0x27bf, 0x27bf], [0x2b1b, 0x2b1c], [0x2b50, 0x2b50],
  [0x2b55, 0x2b55], [0x2e80, 0x2e99], [0x2e9b, 0x2ef3], [0x2f00, 0x2fd5], [0x2ff0, 0x303e], [0x3041, 0x3096],
  [0x3099, 0x30ff], [0x3105, 0x312f], [0x3131, 0x318e], [0x3190, 0x31e5], [0x31ef, 0x321e], [0x3220, 0x3247],
  [0x3250, 0xa48c], [0xa490, 0xa4c6], [0xa960, 0xa97c], [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe10, 0xfe19],
  [0xfe30, 0xfe52], [0xfe54, 0xfe66], [0xfe68, 0xfe6b], [0xff01, 0xff60], [0xffe0, 0xffe6], [0x16fe0, 0x16fe4],
  [0x16ff0, 0x16ff6], [0x17000, 0x18cd5], [0x18cff, 0x18d1e], [0x18d80, 0x18df2], [0x1aff0, 0x1aff3], [0x1aff5, 0x1affb],
  [0x1affd, 0x1affe], [0x1b000, 0x1b122], [0x1b132, 0x1b132], [0x1b150, 0x1b152], [0x1b155, 0x1b155], [0x1b164, 0x1b167],
  [0x1b170, 0x1b2fb], [0x1d300, 0x1d356], [0x1d360, 0x1d376], [0x1f004, 0x1f004], [0x1f0cf, 0x1f0cf], [0x1f18e, 0x1f18e],
  [0x1f191, 0x1f19a], [0x1f200, 0x1f202], [0x1f210, 0x1f23b], [0x1f240, 0x1f248], [0x1f250, 0x1f251], [0x1f260, 0x1f265],
  [0x1f300, 0x1f320], [0x1f32d, 0x1f335], [0x1f337, 0x1f37c], [0x1f37e, 0x1f393], [0x1f3a0, 0x1f3ca], [0x1f3cf, 0x1f3d3],
  [0x1f3e0, 0x1f3f0], [0x1f3f4, 0x1f3f4], [0x1f3f8, 0x1f43e], [0x1f440, 0x1f440], [0x1f442, 0x1f4fc], [0x1f4ff, 0x1f53d],
  [0x1f54b, 0x1f54e], [0x1f550, 0x1f567], [0x1f57a, 0x1f57a], [0x1f595, 0x1f596], [0x1f5a4, 0x1f5a4], [0x1f5fb, 0x1f64f],
  [0x1f680, 0x1f6c5], [0x1f6cc, 0x1f6cc], [0x1f6d0, 0x1f6d2], [0x1f6d5, 0x1f6d8], [0x1f6dc, 0x1f6df], [0x1f6eb, 0x1f6ec],
  [0x1f6f4, 0x1f6fc], [0x1f7e0, 0x1f7eb], [0x1f7f0, 0x1f7f0], [0x1f90c, 0x1f93a], [0x1f93c, 0x1f945], [0x1f947, 0x1f9ff],
  [0x1fa70, 0x1fa7c], [0x1fa80, 0x1fa8a], [0x1fa8e, 0x1fac6], [0x1fac8, 0x1fac8], [0x1facd, 0x1fadc], [0x1fadf, 0x1faea],
  [0x1faef, 0x1faf8], [0x20000, 0x2fffd], [0x30000, 0x3fffd]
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
