# Port of engine/src/diagram/width.ts
#
# How many terminal columns text takes: a CJK character or an emoji takes two, a combining mark or a joiner none. AI-drawn
# diagrams break on exactly this: a box with an emoji in it is drawn one column too wide on every line that has one.
import re
from bisect import bisect_right

from .._js import SPACE_CLASS, trim_end

_tables = None


# Made on first use, so importing the module does no work.
def _load():
    global _tables
    if _tables is None:
        from . import _unicode as u
        runs = [item.split(':') for item in u.RUNS.split()]

        def bounds(text):
            return [int(h, 16) for h in text.split()]

        _tables = (
            [int(start, 16) for start, _ in runs], [int(code, 16) for _, code in runs],
            bounds(u.EMOJI_PRESENTATION), bounds(u.EXTENDED_PICTOGRAPHIC), bounds(u.ZERO_WIDTH),
        )
    return _tables


def _in(bounds, code):
    return bisect_right(bounds, code) & 1 == 1


# Grapheme cluster break classes, as _unicode.GCB_NAMES numbers them.
_CR, _LF, _CONTROL, _EXTEND, _ZWJ, _RI, _PREPEND, _SPACING_MARK, _L, _V, _T, _LV, _LVT = range(1, 14)
_CONSONANT, _INCB_EXTEND, _LINKER = 1, 2, 3
_BREAKING = (_CONTROL, _CR, _LF)


def graphemes(text):
    """The user-perceived characters of a line: an emoji with its modifiers and joiners, a letter with its accents, a flag.
    The extended grapheme clusters of UAX #29, as Intl.Segmenter finds them."""
    out = []
    if not text:
        return out
    starts, codes = _load()[:2]
    start = 0
    prev = 0
    ri = 0            # regional indicators in a row, ending at the previous code point
    emoji = False     # the code points so far end in Extended_Pictographic Extend*
    emoji_zwj = False  # ... followed by a ZWJ
    conjunct = 0      # 1 after InCB Consonant [Extend Linker]*, 2 once a Linker is among them
    for i, char in enumerate(text):
        code = codes[bisect_right(starts, ord(char)) - 1]
        gcb, incb, pictographic = code & 15, (code >> 4) & 3, code >> 6
        if i:
            if prev == _CR and gcb == _LF:
                join = True
            elif prev in _BREAKING or gcb in _BREAKING:
                join = False
            elif prev == _L and gcb in (_L, _V, _LV, _LVT):
                join = True
            elif prev in (_LV, _V) and gcb in (_V, _T):
                join = True
            elif prev in (_LVT, _T) and gcb == _T:
                join = True
            elif gcb in (_EXTEND, _ZWJ, _SPACING_MARK) or prev == _PREPEND:
                join = True
            elif incb == _CONSONANT and conjunct == 2:
                join = True
            elif prev == _ZWJ and pictographic and emoji_zwj:
                join = True
            else:
                join = prev == _RI and gcb == _RI and ri % 2 == 1
            if not join:
                out.append(text[start:i])
                start = i
        ri = ri + 1 if gcb == _RI else 0
        emoji_zwj = gcb == _ZWJ and emoji
        emoji = bool(pictographic) or (gcb == _EXTEND and emoji)
        if incb == _CONSONANT:
            conjunct = 1
        elif incb == _LINKER and conjunct:
            conjunct = 2
        elif not (incb == _INCB_EXTEND and conjunct):
            conjunct = 0
        prev = gcb
    out.append(text[start:])
    return out


# East Asian Wide and Fullwidth, exactly as EastAsianWidth.txt lists them in Unicode 17.0 (engine/src/diagram/width.ts). Emoji
# are tested by property on top.
WIDE = (
    (0x1100, 0x115f), (0x231a, 0x231b), (0x2329, 0x232a), (0x23e9, 0x23ec), (0x23f0, 0x23f0), (0x23f3, 0x23f3), (0x25fd, 0x25fe),
    (0x2614, 0x2615), (0x2630, 0x2637), (0x2648, 0x2653), (0x267f, 0x267f), (0x268a, 0x268f), (0x2693, 0x2693), (0x26a1, 0x26a1),
    (0x26aa, 0x26ab), (0x26bd, 0x26be), (0x26c4, 0x26c5), (0x26ce, 0x26ce), (0x26d4, 0x26d4), (0x26ea, 0x26ea), (0x26f2, 0x26f3),
    (0x26f5, 0x26f5), (0x26fa, 0x26fa), (0x26fd, 0x26fd), (0x2705, 0x2705), (0x270a, 0x270b), (0x2728, 0x2728), (0x274c, 0x274c),
    (0x274e, 0x274e), (0x2753, 0x2755), (0x2757, 0x2757), (0x2795, 0x2797), (0x27b0, 0x27b0), (0x27bf, 0x27bf), (0x2b1b, 0x2b1c),
    (0x2b50, 0x2b50), (0x2b55, 0x2b55), (0x2e80, 0x2e99), (0x2e9b, 0x2ef3), (0x2f00, 0x2fd5), (0x2ff0, 0x303e), (0x3041, 0x3096),
    (0x3099, 0x30ff), (0x3105, 0x312f), (0x3131, 0x318e), (0x3190, 0x31e5), (0x31ef, 0x321e), (0x3220, 0x3247), (0x3250, 0xa48c),
    (0xa490, 0xa4c6), (0xa960, 0xa97c), (0xac00, 0xd7a3), (0xf900, 0xfaff), (0xfe10, 0xfe19), (0xfe30, 0xfe52), (0xfe54, 0xfe66),
    (0xfe68, 0xfe6b), (0xff01, 0xff60), (0xffe0, 0xffe6), (0x16fe0, 0x16fe4), (0x16ff0, 0x16ff6), (0x17000, 0x18cd5),
    (0x18cff, 0x18d1e), (0x18d80, 0x18df2), (0x1aff0, 0x1aff3), (0x1aff5, 0x1affb), (0x1affd, 0x1affe), (0x1b000, 0x1b122),
    (0x1b132, 0x1b132), (0x1b150, 0x1b152), (0x1b155, 0x1b155), (0x1b164, 0x1b167), (0x1b170, 0x1b2fb), (0x1d300, 0x1d356),
    (0x1d360, 0x1d376), (0x1f004, 0x1f004), (0x1f0cf, 0x1f0cf), (0x1f18e, 0x1f18e), (0x1f191, 0x1f19a), (0x1f200, 0x1f202),
    (0x1f210, 0x1f23b), (0x1f240, 0x1f248), (0x1f250, 0x1f251), (0x1f260, 0x1f265), (0x1f300, 0x1f320), (0x1f32d, 0x1f335),
    (0x1f337, 0x1f37c), (0x1f37e, 0x1f393), (0x1f3a0, 0x1f3ca), (0x1f3cf, 0x1f3d3), (0x1f3e0, 0x1f3f0), (0x1f3f4, 0x1f3f4),
    (0x1f3f8, 0x1f43e), (0x1f440, 0x1f440), (0x1f442, 0x1f4fc), (0x1f4ff, 0x1f53d), (0x1f54b, 0x1f54e), (0x1f550, 0x1f567),
    (0x1f57a, 0x1f57a), (0x1f595, 0x1f596), (0x1f5a4, 0x1f5a4), (0x1f5fb, 0x1f64f), (0x1f680, 0x1f6c5), (0x1f6cc, 0x1f6cc),
    (0x1f6d0, 0x1f6d2), (0x1f6d5, 0x1f6d8), (0x1f6dc, 0x1f6df), (0x1f6eb, 0x1f6ec), (0x1f6f4, 0x1f6fc), (0x1f7e0, 0x1f7eb),
    (0x1f7f0, 0x1f7f0), (0x1f90c, 0x1f93a), (0x1f93c, 0x1f945), (0x1f947, 0x1f9ff), (0x1fa70, 0x1fa7c), (0x1fa80, 0x1fa8a),
    (0x1fa8e, 0x1fac6), (0x1fac8, 0x1fac8), (0x1facd, 0x1fadc), (0x1fadf, 0x1faea), (0x1faef, 0x1faf8), (0x20000, 0x2fffd),
    (0x30000, 0x3fffd),
)


def wide(code):
    lo, hi = 0, len(WIDE) - 1
    while lo <= hi:
        mid = (lo + hi) >> 1
        a, b = WIDE[mid]
        if code < a:
            hi = mid - 1
        elif code > b:
            lo = mid + 1
        else:
            return True
    return False


def grapheme_width(grapheme):
    """Columns one grapheme takes in a terminal or a monospace font: 0, 1 or 2."""
    code = ord(grapheme[0]) if grapheme else 0
    if code == 0:
        return 0
    if code < 32 or 0x7f <= code < 0xa0:
        return 0
    if len(grapheme) == 1 and code < 0x300:
        return 1
    _, _, presentation, pictographic, zero = _load()
    codes = [ord(ch) for ch in grapheme]
    # Emoji drawn as emoji: by default, with the emoji variation selector, as a keycap, or a flag (two regional indicators).
    if any(_in(presentation, c) for c in codes) or (any(_in(pictographic, c) for c in codes) and '️' in grapheme):
        return 2
    if '⃣' in grapheme or (len(codes) == 2 and all(0x1f1e6 <= c <= 0x1f1ff for c in codes)):
        return 2
    if wide(code):
        return 2
    if all(_in(zero, c) for c in codes):
        return 0
    return 1


def text_width(text):
    """Columns a line of text takes; for several lines, the widest."""
    most = 0
    for line in text.split('\n'):
        width = 0
        for g in graphemes(line):
            width += grapheme_width(g)
        if width > most:
            most = width
    return most


def pad_to(text, width, align='left'):
    """`text` padded with spaces to `width` columns: on the right, the left, or both. Wider text is returned as it is."""
    room = width - text_width(text)
    if room <= 0:
        return text
    if align == 'right':
        return ' ' * room + text
    if align == 'center':
        return ' ' * (room >> 1) + text + ' ' * (room - (room >> 1))
    return text + ' ' * room


_SPACES = re.compile(f'({SPACE_CLASS}+)')
_ALL_SPACE = re.compile(f'{SPACE_CLASS}+')


def wrap(text, width):
    """Words wrapped to `width` columns (a word longer than a line is broken)."""
    out = []
    for paragraph in text.split('\n'):
        line, used = '', 0
        for word in _SPACES.split(paragraph):
            if not word:
                continue
            w = text_width(word)
            if _ALL_SPACE.fullmatch(word):
                if used and used + w <= width:
                    line += word
                    used += w
                continue
            if used + w <= width:
                line += word
                used += w
                continue
            if used:
                out.append(trim_end(line))
                line, used = '', 0
            if w <= width:
                line, used = word, w
                continue
            for g in graphemes(word):
                gw = grapheme_width(g)
                if used + gw > width and used:
                    out.append(line)
                    line, used = '', 0
                line += g
                used += gw
        out.append(trim_end(line))
    return out
