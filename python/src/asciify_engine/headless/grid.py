# Port of engine/src/headless/grid.ts and CHARACTER_SETS / resolveCharset from engine/src/studio/characters.ts.
#
# Pixels in, characters out, with no dependencies. JavaScript's Float32Array buffers are array('f') here (a store rounds to
# float32, a read gives the float32 back as a double, as in JavaScript); plain numbers and Float64Arrays are Python floats.
# The arithmetic runs in the same order, so the same pixels and options give the same characters and colours.
import math
import re
from array import array
from base64 import b64decode
from bisect import bisect_left
from dataclasses import dataclass
from functools import reduce
from operator import add
from typing import Any, Optional, Sequence

from .._js import js_pow, js_round, to_uint8
from ..diagram.width import grapheme_width, graphemes
from .dither import (
    DITHER_ALIASES,
    PALETTES,
    SHADER_PALETTES,
    STUDIO_DITHER_SET,
    STUDIO_PALETTES,
    dither_pixels,
    resolve_shader_palette,
    single_color_to_five_stops,
)
from .glyph_table import GLYPH_CELL_ASPECT, GLYPH_CHARS, GLYPH_COLS, GLYPH_COVERAGE, GLYPH_INK, GLYPH_ROWS

# All 31 canonical character sets from engine/src/studio/characters.ts (empty to dense by measured glyph ink).
CHARACTER_SETS = {
    'standard': ' .:-=+*#%@',
    'asciify': ' .:-=+YCIFSA#@',
    'minimal': ' .:+',
    'detailed': ' .,:;-~=+*xX#%@',
    'letters': ' .liLTYCFSAWM',
    'technical': ' ._:;+/>=][{}*$#@',
    'blocks': ' ░▒▓█',
    'braille': ' ⠁⠃⠇⡇⣇⣧⣷⣿',
    'fish': " .'-,:;txoSX%#8@",
    'kanji': ' 一二人小大中日本目田長間語書曜驚霧',
    'bars': ' ▁▂▃▄▅▆▇█',
    'quadrants': ' ▗▚▙█',
    'katakana': ' ･ｰﾆﾉﾝｲｼﾘｱﾜﾂﾊｻﾈﾙﾎ',
    'matrix': ' ･ｰ:1ﾆﾉ7ｲｼﾘ2ｱﾂ5ﾊｻ9ﾈ0ﾎ',
    'dots': ' ·∙•○◎◉●',
    'geometric': ' ·◦▫△◇○□◎▪▲◆◉●■',
    'math': ' ·∶∴÷×≈∞∫±≠≡∑∈⊕∀∇∏',
    'stars': ' ·⋆✧☆✦✶★✷✸✹✺',
    'circuit': ' ╶┈╌─│═┼╪╫╋╬',
    'numbers': ' 7132456980',
    'binary': ' 01',
    'bourke': " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    'terminal': ' .-=o#@',
    'dotsSolid': ' ·∙•●',
    'lines': ' -═╪╬',
    'cross': ' ·+xX#',
    'diagonal': ' /╱╳',
    'diamond': ' ·◇◈◆',
    'mixed': ' .:+/◇#@',
    'box': ' ─│┌┐└┘├┤┬┴┼═║╔╗╚╝╬',
    'photo': ' _.,:;*!/<[j7Jy23A#0DRNB',
}

CHARACTER_SET_LABELS = {
    'standard': 'Classic ASCII',
    'asciify': 'Asciify',
    'minimal': 'Minimal',
    'detailed': 'Detailed',
    'letters': 'Letters',
    'technical': 'Technical',
    'blocks': 'Tonal blocks',
    'braille': 'Braille',
    'fish': 'Fish',
    'kanji': 'Kanji (Japanese)',
    'bars': 'Bars',
    'quadrants': 'Quadrants',
    'katakana': 'Katakana (half-width)',
    'matrix': 'Matrix',
    'dots': 'Dots',
    'geometric': 'Geometric',
    'math': 'Math',
    'stars': 'Stars',
    'circuit': 'Circuit',
    'numbers': 'Numbers',
    'binary': 'Binary',
    'bourke': '70 levels (Paul Bourke)',
    'terminal': 'Terminal',
    'dotsSolid': 'Dots (solid)',
    'lines': 'Lines',
    'cross': 'Cross',
    'diagonal': 'Diagonal',
    'diamond': 'Diamond',
    'mixed': 'Mixed',
    'box': 'Box drawing',
    'photo': 'Photo (24 levels)',
}

_CHARSET_ALIASES = {}
for _key in CHARACTER_SETS:
    _CHARSET_ALIASES[_key.lower()] = _key
    _kebab = re.sub(r'([a-z])([A-Z])', r'\1-\2', _key).lower()
    _CHARSET_ALIASES[_kebab] = _key
    _snake = re.sub(r'([a-z])([A-Z])', r'\1_\2', _key).lower()
    _CHARSET_ALIASES[_snake] = _key


def resolve_charset(charset: Optional[str]) -> Optional[str]:
    """A named set's characters (exact or case-insensitive/kebab/snake key), or your own characters with the empty
    first step a ramp needs. None for nothing."""
    if not charset:
        return None
    if isinstance(charset, dict) and 'chars' in charset:
        charset = charset['chars']
    if charset in CHARACTER_SETS:
        return CHARACTER_SETS[charset]
    alias = _CHARSET_ALIASES.get(charset.lower())
    if alias is not None:
        return CHARACTER_SETS[alias]
    return charset if charset.startswith(' ') else ' ' + charset


_WIDE_RE = re.compile(
    r'^[\u1100-\u115f\u2e80-\ua4cf\ua960-\ua97c\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6b\uff01-\uff60\uffe0-\uffe6]'
    r'|^[\U00016fe0-\U0001b2fb\U0001f004-\U0001faff\U00020000-\U0003fffd]'
)
_PLAIN_ASCII = re.compile(r'^[\x20-\x7e]*$')


def _split_cells(s: str) -> list:
    return list(s) if _PLAIN_ASCII.match(s) else graphemes(s)


def is_wide_glyph(glyph: str) -> bool:
    """A full-width glyph (CJK ideographs incl. Extension G, kana, Hangul, full-width forms, or emoji): fills a square."""
    return grapheme_width(glyph) == 2 or bool(_WIDE_RE.match(glyph))


def is_wide_charset(chars: str) -> bool:
    """True when most visible characters in a charset are full-width (e.g. Kanji or emoji), so cells default to square aspect."""
    visible = [g for g in graphemes(chars) if g.strip()]
    return len(visible) > 0 and sum(1 for g in visible if is_wide_glyph(g)) * 2 > len(visible)


@dataclass
class AsciiGrid:
    """A grid of characters. `colors` (and `backgrounds`) hold RGB per cell, row by row, when the grid has them. `alpha` is
    how much of each cell the picture covers, 0 to 255, when it had transparent parts (`to_block_grid` in colour)."""
    columns: int
    rows: int
    #: One string per row, `columns` characters each.
    lines: list
    colors: Optional[bytes]
    background: str
    #: Height over width of a cell the grid was made for, so writers keep the picture's proportions.
    cell_aspect: Optional[float] = None
    backgrounds: Optional[bytes] = None
    alpha: Optional[bytes] = None


def _f32(n):
    return array('f', bytes(4 * n))


def _get(obj, key, default=None):
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _pixel_data(data):
    """Pixel values as bytes, each as JavaScript's `value & 255` reads it."""
    if isinstance(data, (bytes, bytearray)):
        return data
    try:
        view = memoryview(data)
        if view.format in ('B', 'b', 'c'):
            return view.tobytes()
    except TypeError:
        pass
    out = bytearray()
    for v in data:
        if isinstance(v, int):
            out.append(v & 255)
        else:
            v = float(v)
            out.append(0 if v != v or v in (math.inf, -math.inf) else int(v) & 255)
    return bytes(out)


def _read_pixels(pixels, name):
    width, height = _get(pixels, 'width'), _get(pixels, 'height')
    channels = _get(pixels, 'channels') or 4
    data = _get(pixels, 'data')
    data = None if data is None else _pixel_data(data)
    if not (width and height and width > 0 and height > 0) or data is None or len(data) < width * height * channels:
        raise ValueError(f'{name} needs width × height × channels pixel values.')
    return data, int(width), int(height), int(channels)


# sRGB transfer, both ways: pixels are averaged as light (right for shrinking a picture), then shaped and matched as seen.
TO_LINEAR = _f32(256)
for _i in range(256):
    _c = _i / 255
    TO_LINEAR[_i] = _c / 12.92 if _c <= 0.04045 else js_pow((_c + 0.055) / 1.055, 2.4)
_LINEAR = TO_LINEAR.tolist()
# The luminance terms each channel value adds, as 0.2126 * red + 0.7152 * green + 0.0722 * blue computes them.
_LUM_R = [0.2126 * v for v in _LINEAR]
_LUM_G = [0.7152 * v for v in _LINEAR]
_LUM_B = [0.0722 * v for v in _LINEAR]
# Linear light back to the perceptual scale through a table, interpolated: a power per sub-cell was the largest cost of a
# frame, and the table differs from the exact curve by under 2e-5.
PERCEPTUAL_STEPS = 4096
PERCEPTUAL = _f32(PERCEPTUAL_STEPS + 2)
for _i in range(PERCEPTUAL_STEPS + 2):
    _v = min(1, _i / PERCEPTUAL_STEPS)
    PERCEPTUAL[_i] = _v * 12.92 if _v <= 0.0031308 else 1.055 * js_pow(_v, 1 / 2.4) - 0.055
_PERCEPTUAL = PERCEPTUAL.tolist()


def to_perceptual(v):
    x = v * PERCEPTUAL_STEPS
    i = int(x)
    return _PERCEPTUAL[i] + (_PERCEPTUAL[i + 1] - _PERCEPTUAL[i]) * (x - i)


# x ** power on 0–1 through a table, for the sharpening a cell's parts take; rebuilt only when the power changes.
_POWER, _POWERED = 0, []


def powered_table(power):
    global _POWER, _POWERED
    if power != _POWER:
        table = _f32(1026)
        for i in range(1026):
            table[i] = js_pow(min(1, i / 1024), power)
        _POWER, _POWERED = power, table.tolist()
    return _POWERED


def clamp01(v):
    return 0 if v < 0 else 1 if v > 1 else v


SUB = GLYPH_COLS * GLYPH_ROWS
# v5 GPU-calibrated matching weights (matching engine/src/headless/grid.ts).
DIM_WEIGHT, STRUCTURE, EXTRA_INK, SOFTEN, TONE_WEIGHT, SHIFT_COST = 1.4, 0.08, 1, 0.65, 128, 0.15
KEEP_MARGIN, KEEP_TONE, FILL_ALL, INK_SCALE, STROKE_LIFT = 1.6, 0.1, 'symbols', 1.45, 0.45
SHAPE_GAMMA = 0.85
EDGE_CUT, GRAD_WEIGHT = 0.12, 0.5
TONE_CONTRAST, TONE_EDGE = 1.15, 0.75
TONE_KEEP = 1.5
BAYER = (0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5)
# 8x8 Bayer ordered matrix (64 levels, matching to_block_grid) for smooth, flicker-free ordered dithering.
BAYER8 = _f32(64)
for _by in range(8):
    for _bx in range(8):
        _bq = BAYER[(_by >> 1) * 4 + (_bx >> 1)]
        _bsub = ((_by & 1) << 1) | (_bx & 1)
        _bsr = 0 if _bsub == 0 else 1 if _bsub == 3 else 2 if _bsub == 2 else 3
        BAYER8[_by * 8 + _bx] = (_bq * 4 + _bsr + 0.5) / 64
_BAYER8 = BAYER8.tolist()


def soften(v, at, out, amount):
    """Spreads each sub-cell a little into its neighbours across and down (weight `amount` shared between the two), so a
    stroke a third of a cell off centre still matches the glyph with that stroke centred. Applied alike to glyphs and to
    the picture."""
    if amount <= 0:
        for k in range(SUB):
            out[k] = v[at + k]
        return
    self_w = 1 - amount
    side = amount * 0.25
    v0, v1, v2 = v[at], v[at + 1], v[at + 2]
    v3, v4, v5 = v[at + 3], v[at + 4], v[at + 5]
    v6, v7, v8 = v[at + 6], v[at + 7], v[at + 8]
    v9, v10, v11 = v[at + 9], v[at + 10], v[at + 11]
    v12, v13, v14 = v[at + 12], v[at + 13], v[at + 14]
    out[0] = v0 * self_w + (v0 + v1 + v0 + v3) * side
    out[1] = v1 * self_w + (v0 + v2 + v1 + v4) * side
    out[2] = v2 * self_w + (v1 + v2 + v2 + v5) * side
    out[3] = v3 * self_w + (v3 + v4 + v0 + v6) * side
    out[4] = v4 * self_w + (v3 + v5 + v1 + v7) * side
    out[5] = v5 * self_w + (v4 + v5 + v2 + v8) * side
    out[6] = v6 * self_w + (v6 + v7 + v3 + v9) * side
    out[7] = v7 * self_w + (v6 + v8 + v4 + v10) * side
    out[8] = v8 * self_w + (v7 + v8 + v5 + v11) * side
    out[9] = v9 * self_w + (v9 + v10 + v6 + v12) * side
    out[10] = v10 * self_w + (v9 + v11 + v7 + v13) * side
    out[11] = v11 * self_w + (v10 + v11 + v8 + v14) * side
    out[12] = v12 * self_w + (v12 + v13 + v9 + v12) * side
    out[13] = v13 * self_w + (v12 + v14 + v10 + v13) * side
    out[14] = v14 * self_w + (v13 + v14 + v11 + v14) * side


FILL = ' .:-=+*#%@'
FILL_SYMBOLS = ' .,:;\'`"^-_~=+*<>!?|/\\()[]{}#%@&$'


class GlyphTable:
    __slots__ = ('coverage', 'mean', 'shape', 'weight', 'shifted', 'fast')

    def __init__(self, coverage, mean, shape, weight):
        self.coverage, self.mean, self.shape, self.weight, self.shifted, self.fast = coverage, mean, shape, weight, None, None


_table = None
_measured = {}


def _usable(glyphs):
    coverage, ink = _get(glyphs, 'coverage'), _get(glyphs, 'ink')
    return coverage is not None and ink is not None and len(coverage) == len(GLYPH_CHARS) * SUB and len(ink) == len(GLYPH_CHARS)


def glyph_table(glyphs=None):
    global _table
    if glyphs is not None and _usable(glyphs):
        key = (tuple(_get(glyphs, 'coverage')), tuple(_get(glyphs, 'ink')))
        own = _measured.get(key)
        if own is None:
            if len(_measured) >= 16:
                _measured.clear()
            own = _measured[key] = build_table(array('f', [clamp01(v / 255) for v in key[0]]), array('f', [clamp01(v) for v in key[1]]))
        return own
    if _table is not None:
        return _table
    raw = b64decode(GLYPH_COVERAGE)
    coverage, mean = _f32(len(raw)), _f32(len(GLYPH_CHARS))
    for i in range(len(raw)):
        coverage[i] = raw[i] / 255
    for g in range(len(GLYPH_CHARS)):
        mean[g] = GLYPH_INK[g]
    _table = build_table(coverage, mean)
    return _table


def build_table(coverage, mean):
    """A glyph's tone is the light it gives off at reading size, measured with anti-aliasing; its strokes come from the outline."""
    count = len(GLYPH_CHARS)
    shape = _f32(len(coverage))
    peak = 0
    for v in coverage:
        peak = max(peak, v)
    weight = _f32(SUB)
    for k in range(SUB):
        most = 0
        for g in range(count):
            most = max(most, coverage[g * SUB + k])
        weight[k] = js_pow(most / peak, DIM_WEIGHT)
        for g in range(count):
            shape[g * SUB + k] = coverage[g * SUB + k] / peak
    soft, one = _f32(len(shape)), _f32(SUB)
    for g in range(count):
        soften(shape, g * SUB, one, SOFTEN)
        top = 0
        for k in range(SUB):
            top = max(top, one[k])
        for k in range(SUB):
            soft[g * SUB + k] = one[k] / top if top > 0 else 0
    return GlyphTable(coverage, mean, soft, weight)


def shifted_table(t):
    """The glyph side of the shape score, laid out for a dot product, plus directional gradients and clipped-edge penalty."""
    if t.shifted is not None:
        return t.shifted
    count = len(GLYPH_CHARS)
    ink = _f32(count * 3 * SUB)
    square = _f32(count * 3)
    gx = _f32(count * 3)
    gy = _f32(count * 3)
    for g in range(count):
        for s in range(3):
            shift, at = s - 1, (g * 3 + s) * SUB
            sq = 0.0
            sum_gx = 0.0
            sum_top = 0.0
            sum_bot = 0.0
            for y in range(GLYPH_ROWS):
                c0 = 0.0
                c2 = 0.0
                for x in range(GLYPH_COLS):
                    frm, k = x - shift, y * GLYPH_COLS + x
                    v = 0.0 if frm < 0 or frm >= GLYPH_COLS else t.shape[g * SUB + y * GLYPH_COLS + frm]
                    ink[at + k] = t.weight[k] * v
                    sq += t.weight[k] * v * v
                    if x == 0:
                        c0 = v
                    elif x == GLYPH_COLS - 1:
                        c2 = v
                    if y < 2:
                        sum_top += v
                    elif y >= GLYPH_ROWS - 2:
                        sum_bot += v
                if shift != 0:
                    dropped_x = 0 if shift < 0 else GLYPH_COLS - 1
                    dropped_k = y * GLYPH_COLS + dropped_x
                    dropped_v = t.shape[g * SUB + dropped_k]
                    sq += t.weight[dropped_k] * dropped_v * dropped_v
                sum_gx += c2 - c0
            square[g * 3 + s] = sq
            gx[g * 3 + s] = sum_gx / GLYPH_ROWS
            gy[g * 3 + s] = (sum_bot - sum_top) / (2 * GLYPH_COLS)
    t.shifted = (ink, square, gx, gy)
    return t.shifted


# Printable ASCII without letters and digits: punctuation and symbols only, for a cleaner, more graphic look in 'shape' mode.
ASCII_SYMBOLS = ' .,:;\'`"^-_~=+*<>!?|/\\()[]{}#%@&$'


def glyph_ink(char, glyphs=None):
    """The measured ink of a printable ASCII character, 0–1 of its cell, or None for any other character."""
    if len(char) != 1 or char not in GLYPH_CHARS:
        return None
    return glyph_table(glyphs).mean[GLYPH_CHARS.index(char)]


def _finite(value, fallback, lo, hi):
    if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
        return min(hi, max(lo, value))
    return fallback


def sample_shrink(data, width, height, channels, ground, columns, step, sub_y, col_at, col_cell, tones, counts, cell_rgb, cell_counts):
    """Adds every `step`-th pixel's light to the sub-cell (and the cell colour) it falls in."""
    offset, sub_columns = step >> 1, columns * GLYPH_COLS
    sub_x, per_col, per_row = [0] * width, [0.0] * sub_columns, [0.0] * (len(tones) // sub_columns)
    for x in range(offset, width, step):
        c = col_cell[x]
        sx = c * GLYPH_COLS + (col_at[x] - c * SUB)
        sub_x[x] = sx
        per_col[sx] += 1
    for y in range(offset, height, step):
        per_row[sub_y[y]] += 1
    row_sum = [0.0] * sub_columns
    row_rgb = [0.0] * (columns * 3) if cell_rgb is not None else None
    landing = [(sx // GLYPH_COLS) * SUB + sx % GLYPH_COLS for sx in range(sub_columns)]
    row_at = -1

    def flush():
        if row_at < 0:
            return
        r = row_at // GLYPH_ROWS
        row_base = r * columns * SUB + (row_at - r * GLYPH_ROWS) * GLYPH_COLS
        for sx in range(sub_columns):
            tones[row_base + landing[sx]] += row_sum[sx]
            row_sum[sx] = 0.0
        if row_rgb is not None:
            base = r * columns * 3
            for i in range(len(row_rgb)):
                cell_rgb[base + i] += row_rgb[i]
                row_rgb[i] = 0.0

    xs = range(offset, width, step)
    sxs = [sub_x[x] for x in xs]
    cells3 = [col_cell[x] * 3 for x in xs]
    span = channels * step
    lin, lum_r, lum_g, lum_b = _LINEAR, _LUM_R, _LUM_G, _LUM_B
    inv255 = 1 / 255
    for y in range(offset, height, step):
        sy = sub_y[y]
        if sy != row_at:
            flush()
            row_at = sy
        i = (y * width + offset) * channels
        end = i + len(xs) * span
        if channels == 1:
            values = data[i:end:span]
            if row_rgb is None:
                for v, sx in zip(values, sxs):
                    row_sum[sx] += lin[v]
            else:
                for v, sx, cell in zip(values, sxs, cells3):
                    red = lin[v]
                    row_sum[sx] += red
                    row_rgb[cell] += red
                    row_rgb[cell + 1] += red
                    row_rgb[cell + 2] += red
            continue
        reds, greens, blues = data[i:end:span], data[i + 1:end:span], data[i + 2:end:span]
        alphas = data[i + 3:end:span] if channels == 4 else b'\xff' * len(reds)
        for rv, gv, bv, alpha, sx, cell in zip(reds, greens, blues, alphas, sxs, cells3):
            if alpha == 255:
                row_sum[sx] += lum_r[rv] + lum_g[gv] + lum_b[bv]
                if row_rgb is not None:
                    row_rgb[cell] += lin[rv]
                    row_rgb[cell + 1] += lin[gv]
                    row_rgb[cell + 2] += lin[bv]
                continue
            a = alpha * inv255
            g0 = ground * (1 - a)
            red, green, blue = lin[rv] * a + g0, lin[gv] * a + g0, lin[bv] * a + g0
            row_sum[sx] += 0.2126 * red + 0.7152 * green + 0.0722 * blue
            if row_rgb is not None:
                row_rgb[cell] += red
                row_rgb[cell + 1] += green
                row_rgb[cell + 2] += blue
    flush()
    sub_rows = len(per_row)
    for sy in range(sub_rows):
        r = sy // GLYPH_ROWS
        row_base = r * columns * SUB + (sy - r * GLYPH_ROWS) * GLYPH_COLS
        n = per_row[sy]
        for sx in range(sub_columns):
            counts[row_base + landing[sx]] = n * per_col[sx]
    if cell_counts is not None:
        for r in range(len(cell_counts) // columns):
            rows_in = 0.0
            for k in range(GLYPH_ROWS):
                at = r * GLYPH_ROWS + k
                rows_in += per_row[at] if at < len(per_row) else 0
            for c in range(columns):
                cols_in = 0.0
                for k in range(GLYPH_COLS):
                    cols_in += per_col[c * GLYPH_COLS + k]
                cell_counts[r * columns + c] = rows_in * cols_in


def finish_tones(tones, counts):
    """Each sub-cell's average light, back on the perceptual scale."""
    out = []
    for t, n in zip(tones, counts):
        v = t / n if n else 0
        out.append(to_perceptual(0 if v < 0 else 1 if v > 1 else v))
    tones[:] = array('f', out)


def fill_targets(tones, target, lo, hi, contrast, brightness, gamma, light):
    """What each sub-cell asks for, 0 to 1, after levels, contrast, brightness and gamma."""
    span, inv_gamma = 1 / max(hi - lo, 1e-3), 1 / gamma
    out = []
    for tone in tones:
        t = (tone - lo) * span
        t = 0 if t < 0 else 1 if t > 1 else t
        t = (t - 0.5) * contrast + 0.5 + brightness
        t = 0 if t < 0 else 1 if t > 1 else t
        if gamma != 1:
            t = js_pow(t, inv_gamma)
        out.append(1 - t if light else t)
    target[:] = array('f', out)


def shape_score_at(at, soft, shape, weight, limit):
    """Fallback shape score when EXTRA_INK != 1."""
    score = math.inf
    for shift in (-1, 0, 1):
        if shift and not SHIFT_COST:
            continue
        total = SHIFT_COST if shift else 0
        y = 0
        while y < GLYPH_ROWS and total < limit:
            row = y * GLYPH_COLS
            src = at + row
            for x in range(GLYPH_COLS):
                frm = x - shift
                ink = 0 if frm < 0 or frm >= GLYPH_COLS else shape[src + frm]
                d = ink - soft[row + x]
                total += (d * d * EXTRA_INK if d > 0 else d * d) * weight[row + x]
            y += 1
        if total < score:
            score = total
    return score


def _spread_neighbor(target, idx, error, frac, stride, base_means, self_mean):
    w = frac
    if base_means is not None:
        nb = base_means[idx]
        if nb <= 0.004 or nb >= 0.996:
            return
        diff = nb - self_mean
        g = 1 - (-diff if diff < 0 else diff) / EDGE_CUT
        if g <= 0:
            return
        w *= g
    e = error * w
    if stride == 1:
        target[idx] += e
        return
    at = idx * stride
    for k in range(at, at + stride):
        target[k] += e


def spread_error(target, columns, rows, c, r, error, stride, base_means=None):
    """Hands the tone a cell could not show to the cells still to come, damped across luminance discontinuities."""
    self_idx = r * columns + c
    self_mean = 0.0
    if base_means is not None:
        self_mean = base_means[self_idx]
        if self_mean <= 0.004 or self_mean >= 0.996:
            return
    if c + 1 < columns:
        _spread_neighbor(target, self_idx + 1, error, 0.4375, stride, base_means, self_mean)
    if r + 1 >= rows:
        return
    next_row = self_idx + columns
    if c > 0:
        _spread_neighbor(target, next_row - 1, error, 0.1875, stride, base_means, self_mean)
    _spread_neighbor(target, next_row, error, 0.3125, stride, base_means, self_mean)
    if c + 1 < columns:
        _spread_neighbor(target, next_row + 1, error, 0.0625, stride, base_means, self_mean)


def _fast_rows(t):
    """shifted_table per glyph: (ink_tuple, square, gx, gy) for shifts 0 (-1), 1 (0), 2 (+1)."""
    ink, square, gx, gy = shifted_table(t)
    ink = ink.tolist()
    sq = square.tolist()
    gxl = gx.tolist()
    gyl = gy.tolist()
    t.fast = [
        tuple((tuple(ink[(g * 3 + s) * SUB:(g * 3 + s + 1) * SUB]), sq[g * 3 + s], gxl[g * 3 + s], gyl[g * 3 + s]) for s in range(3))
        for g in range(len(GLYPH_CHARS))
    ]
    return t.fast


def fast_score_of(rows, soft, glyph, soft_square, cell_gx, cell_gy, limit):
    """The shape score from shifted_table: unrolled 15-element dot products + directional gradient with exact shift pruning."""
    s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14 = soft
    g_shifts = rows[glyph]
    # Shift 0 (centred, s = 1)
    ink, square, ggx, ggy = g_shifts[1]
    i0, i1, i2, i3, i4, i5, i6, i7, i8, i9, i10, i11, i12, i13, i14 = ink
    dot = (i0 * s0 + i1 * s1 + i2 * s2 + i3 * s3 + i4 * s4 + i5 * s5 + i6 * s6 + i7 * s7 + i8 * s8 + i9 * s9
           + i10 * s10 + i11 * s11 + i12 * s12 + i13 * s13 + i14 * s14)
    score = square - 2 * dot + soft_square
    if GRAD_WEIGHT > 0:
        dx = ggx - cell_gx
        dy = ggy - cell_gy
        score += GRAD_WEIGHT * (dx * dx + dy * dy)
    if not SHIFT_COST or SHIFT_COST >= limit or SHIFT_COST >= score:
        return score

    # Shift -1 (s = 0)
    ink, square, ggx, ggy = g_shifts[0]
    i0, i1, i2, i3, i4, i5, i6, i7, i8, i9, i10, i11, i12, i13, i14 = ink
    dot = (i0 * s0 + i1 * s1 + i2 * s2 + i3 * s3 + i4 * s4 + i5 * s5 + i6 * s6 + i7 * s7 + i8 * s8 + i9 * s9
           + i10 * s10 + i11 * s11 + i12 * s12 + i13 * s13 + i14 * s14)
    v = square - 2 * dot + soft_square + SHIFT_COST
    if GRAD_WEIGHT > 0:
        dx = ggx - cell_gx
        dy = ggy - cell_gy
        v += GRAD_WEIGHT * (dx * dx + dy * dy)
    if v < score:
        score = v

    # Shift +1 (s = 2)
    ink, square, ggx, ggy = g_shifts[2]
    i0, i1, i2, i3, i4, i5, i6, i7, i8, i9, i10, i11, i12, i13, i14 = ink
    dot = (i0 * s0 + i1 * s1 + i2 * s2 + i3 * s3 + i4 * s4 + i5 * s5 + i6 * s6 + i7 * s7 + i8 * s8 + i9 * s9
           + i10 * s10 + i11 * s11 + i12 * s12 + i13 * s13 + i14 * s14)
    v = square - 2 * dot + soft_square + SHIFT_COST
    if GRAD_WEIGHT > 0:
        dx = ggx - cell_gx
        dy = ggy - cell_gy
        v += GRAD_WEIGHT * (dx * dx + dy * dy)
    return v if v < score else score


def match_cells(columns, rows, target, glyphs, indices, shape, weight, table, tone_of, stroke_tone, fill, shape_mode, sharpness, sharpen,
                diffuse, ordered, previous, cell_rgb, stride):
    """Picks every cell's character. Flat cells take a fill character by tone; cells with structure are matched by shape."""
    out = []
    colors = bytearray(columns * rows * 3) if cell_rgb is not None else None
    soft_target = _f32(SUB)
    in_fill = [False] * len(glyphs)
    for g in fill:
        in_fill[g] = True
    by_tone = sorted(range(len(indices)), key=lambda g: stroke_tone[g])
    tone_sorted = [stroke_tone[g] for g in by_tone]
    glyph_index = {char: g for g, char in enumerate(glyphs)}
    picked = [0] * columns
    keep_tone = KEEP_TONE if shape_mode else KEEP_TONE * TONE_KEEP
    fast_shape = shape_mode and EXTRA_INK == 1
    fast = (table.fast or _fast_rows(table)) if fast_shape else None
    base_means = cell_means(target, stride).tolist() if (diffuse and shape_mode and EDGE_CUT > 0) else None
    fill_order = [-1] * len(glyphs)
    for i, g in enumerate(fill):
        if fill_order[g] < 0:
            fill_order[g] = i
    sorted_fill = sorted(fill, key=lambda g: (tone_of[g], fill_order[g]))
    sorted_tone = [tone_of[g] for g in sorted_fill]
    last = len(sorted_fill) - 1
    w_list = weight.tolist()

    def run_start(i):
        while i > 0 and sorted_tone[i - 1] == sorted_tone[i]:
            i -= 1
        return i

    for r in range(rows):
        prev_line = _split_cells(previous[r]) if previous is not None and r < len(previous) and previous[r] else None
        for c in range(columns):
            base = (r * columns + c) * stride
            cell = target[base:base + stride].tolist()
            cell = [0.0 if v < 0 else 1.0 if v > 1 else v for v in cell]
            want = reduce(add, cell, 0.0) / stride
            most = max(0.0, max(cell))
            best, spread2, best_score = 0, 0.0, math.inf
            if shape_mode:
                for v in cell:
                    d = v - want
                    spread2 += d * d
            structured = shape_mode and math.sqrt(spread2 / SUB) > STRUCTURE * (want + 0.08)
            keep = glyph_index.get(prev_line[c]) if prev_line is not None and c < len(prev_line) else None
            if structured:
                if sharpness > 1 and most > 0:
                    inv_most = 1024 / most
                    sharpened = []
                    for v in cell:
                        x = v * inv_most
                        i = int(x)
                        sharpened.append(most * (sharpen[i] + (sharpen[i + 1] - sharpen[i]) * (x - i)))
                    cell = array('f', sharpened)
                soften(cell, 0, soft_target, SOFTEN)
                peak = 1e-6
                for v in soft_target:
                    if v > peak:
                        peak = v
                inv_peak = 1 / peak
                for k in range(SUB):
                    soft_target[k] *= inv_peak
                soft = soft_target.tolist()
                s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14 = soft
                soft_square = 0.0
                cell_gx = 0.0
                cell_gy = 0.0
                if fast_shape:
                    soft_square = (
                        w_list[0] * s0 * s0 + w_list[1] * s1 * s1 + w_list[2] * s2 * s2 + w_list[3] * s3 * s3 + w_list[4] * s4 * s4
                        + w_list[5] * s5 * s5 + w_list[6] * s6 * s6 + w_list[7] * s7 * s7 + w_list[8] * s8 * s8 + w_list[9] * s9 * s9
                        + w_list[10] * s10 * s10 + w_list[11] * s11 * s11 + w_list[12] * s12 * s12 + w_list[13] * s13 * s13 + w_list[14] * s14 * s14
                    )
                    if GRAD_WEIGHT > 0:
                        cell_gx = ((s2 - s0) + (s5 - s3) + (s8 - s6) + (s11 - s9) + (s14 - s12)) * 0.2
                        cell_gy = ((s9 + s10 + s11 + s12 + s13 + s14) - (s0 + s1 + s2 + s3 + s4 + s5)) * (1 / 6)
                hi = bisect_left(tone_sorted, want)
                lo = hi - 1
                lo_open, hi_open = lo >= 0, hi < len(by_tone)
                while lo_open or hi_open:
                    use_lo = lo_open and (not hi_open or want - tone_sorted[lo] <= tone_sorted[hi] - want)
                    g = by_tone[lo if use_lo else hi]
                    miss = stroke_tone[g] - want
                    tone_cost = TONE_WEIGHT * miss * miss
                    if tone_cost >= best_score:
                        if use_lo:
                            lo_open = False
                        else:
                            hi_open = False
                        continue
                    score = tone_cost + (
                        fast_score_of(fast, soft, indices[g], soft_square, cell_gx, cell_gy, best_score - tone_cost)
                        if fast_shape
                        else shape_score_at(indices[g] * SUB, soft, shape, weight, best_score - tone_cost)
                    )
                    if score < best_score:
                        best_score, best = score, g
                    if use_lo:
                        lo -= 1
                        lo_open = lo >= 0
                    else:
                        hi += 1
                        hi_open = hi < len(by_tone)
                if keep is not None and keep != best:
                    miss = stroke_tone[keep] - want
                    kept_tone = TONE_WEIGHT * miss * miss
                    kept = kept_tone + (
                        fast_score_of(fast, soft, indices[keep], soft_square, cell_gx, cell_gy, best_score + KEEP_MARGIN - kept_tone)
                        if fast_shape
                        else shape_score_at(indices[keep] * SUB, soft, shape, weight, math.inf)
                    )
                    if kept <= best_score + KEEP_MARGIN:
                        best = keep
            elif ordered:
                up = bisect_left(sorted_tone, want)
                hi = sorted_fill[up] if up <= last else -1
                down = up if up <= last and sorted_tone[up] == want else up - 1
                if down >= 0:
                    down = run_start(down)
                lo = sorted_fill[down] if down >= 0 else -1
                if lo < 0:
                    best = hi
                elif hi < 0 or hi == lo:
                    best = lo
                else:
                    span = tone_of[hi] - tone_of[lo]
                    best = hi if span and (want - tone_of[lo]) / span > _BAYER8[(r & 7) * 8 + (c & 7)] else lo
                if keep is not None and keep != best and want > 0 and in_fill[keep] and abs(tone_of[keep] - want) <= keep_tone:
                    best = keep
            else:
                up = bisect_left(sorted_tone, want)
                down = up - 1
                best_delta = math.inf
                for side in (0, 1):
                    i = (run_start(down) if down >= 0 else -1) if side == 0 else (up if up <= last else -1)
                    if i < 0:
                        continue
                    g = sorted_fill[i]
                    d = abs(sorted_tone[i] - want)
                    if d < best_delta or (d == best_delta and fill_order[g] < fill_order[best]):
                        best_delta, best = d, g
                if keep is not None and keep != best and want > 0 and in_fill[keep] and abs(tone_of[keep] - want) <= best_delta + keep_tone:
                    best = keep
            picked[c] = best
            if diffuse:
                spread_error(target, columns, rows, c, r, want - (stroke_tone if structured else tone_of)[best], stride, base_means)
            if colors is not None:
                at = (r * columns + c) * 3
                for k in range(3):
                    v = cell_rgb[at + k]
                    colors[at + k] = to_uint8(js_round(to_perceptual(0 if v < 0 else 1 if v > 1 else v) * 255))
        out.append(''.join(glyphs[g] for g in picked))
    return out, (bytes(colors) if colors is not None else None)


def cell_means(target, stride):
    """Each cell's mean over its `stride` parts."""
    values = target.tolist()
    return array('f', [reduce(add, values[i * stride:(i + 1) * stride], 0) / stride for i in range(len(values) // stride)])


def edge_sharpened(cells, columns, rows, amount):
    """Each cell pushed away from the mean of its eight neighbours by `amount` (edges replicated), kept in 0–1."""
    if not amount:
        return cells
    values = cells.tolist()
    out = []
    for r in range(rows):
        for c in range(columns):
            total = 0
            for dy in (-1, 0, 1):
                y = 0 if r + dy < 0 else rows - 1 if r + dy >= rows else r + dy
                for dx in (-1, 0, 1):
                    if not dx and not dy:
                        continue
                    x = 0 if c + dx < 0 else columns - 1 if c + dx >= columns else c + dx
                    total += values[y * columns + x]
            t = values[r * columns + c]
            v = t + amount * (t - total / 8)
            out.append(0 if v < 0 else 1 if v > 1 else v)
    return array('f', out)


def levels_of(tones):
    """The 1st and 99th percentile tones (on a 256-step histogram), or the full range for a nearly flat picture."""
    lo, hi = 0, 1
    hist = [0] * 256
    for t in tones:
        at = int(t * 255 + 0.5)
        if 0 <= at < 256:
            hist[at] += 1
    need = len(tones) * 0.01
    acc = 0
    for v in range(256):
        acc += hist[v]
        if acc >= need:
            lo = v / 255
            break
    acc = 0
    for v in range(255, -1, -1):
        acc += hist[v]
        if acc >= need:
            hi = v / 255
            break
    if hi - lo < 0.05:
        lo, hi = 0, 1
    return lo, hi


def prepare_match(charset, glyphs_option, sharpness, mode):
    """The glyphs a grid may use and their tones."""
    mean = glyph_table(glyphs_option).mean
    resolved = resolve_charset(charset)
    pool = _split_cells(resolved or GLYPH_CHARS)
    known = [char for char in pool if char in GLYPH_CHARS]
    has_non_ascii = len(known) < len(pool)
    glyphs = list(dict.fromkeys(pool if has_non_ascii else (known if len(known) >= 2 else list(GLYPH_CHARS)) if mode == 'shape' else pool))
    indices = [GLYPH_CHARS.index(char) if char in GLYPH_CHARS else -1 for char in glyphs]
    all_known = all(i >= 0 for i in indices)
    sharpness = _finite(sharpness, 1.8, 1, 4)
    shape_mode = mode == 'shape' and all_known
    fill_set = None if FILL_ALL == 'all' else FILL_SYMBOLS if FILL_ALL == 'symbols' else FILL
    every = list(range(len(glyphs)))
    fill = [g for g in every if glyphs[g] in fill_set] if shape_mode and fill_set else every
    if len(fill) < 2:
        fill = every
    ramp = [g for g in every if glyphs[g] in FILL] if shape_mode else fill
    fill_top = max([*(mean[indices[g]] if all_known else 0 for g in (ramp or fill)), 1e-6]) * (INK_SCALE if shape_mode else 1)
    tone_of = [mean[index] / fill_top if all_known else g / max(1, len(glyphs) - 1) for g, index in enumerate(indices)]
    stroke_tone = [t * (js_pow(INK_SCALE, STROKE_LIFT) if shape_mode else 1) for t in tone_of]
    return glyphs, indices, tone_of, stroke_tone, fill, shape_mode, sharpness


def grid_params(width, height, columns, rows, cell_aspect, background, mode, contrast, brightness, gamma, dither, color, charset=None, cols=None):
    """The grid size and tone settings the options ask for."""
    resolved = resolve_charset(charset)
    default_aspect = 1 if (resolved and is_wide_charset(resolved)) else GLYPH_CELL_ASPECT
    cell_aspect = _finite(cell_aspect, default_aspect, 0.25, 8)
    raw_cols = columns if columns is not None else cols
    columns = js_round(_finite(raw_cols, 80, 1, 2000))
    rows = js_round(_finite(rows, max(1, js_round(columns * (height / width) / cell_aspect)), 1, 2000))
    light = background == 'light'
    mode = 'tone' if mode == 'tone' else 'shape'
    contrast, brightness, gamma = _finite(contrast, 1, 0, 3), _finite(brightness, 0, -1, 1), _finite(gamma, 1, 0.1, 5)
    dither = 'diffuse' if dither is None else dither
    oklab_dither = dither.strip().lower() if _is_studio_dither(dither) else None
    diffuse = (oklab_dither is None) and (dither is True or dither == 'diffuse')
    ordered = (oklab_dither is None) and (dither == 'ordered')
    return int(columns), int(rows), cell_aspect, light, mode, contrast, brightness, gamma, diffuse, ordered, oklab_dither, bool(color)


def _is_studio_dither(dither) -> bool:
    if not isinstance(dither, str):
        return False
    low = dither.strip().lower()
    return low in STUDIO_DITHER_SET or low in DITHER_ALIASES


_HEX6_RE = re.compile(r'^#?([0-9a-f]{3}|[0-9a-f]{6})$', re.IGNORECASE)


def _normalize_hex6(raw: str) -> Optional[str]:
    m = _HEX6_RE.match(raw.strip())
    if not m:
        return None
    h = m.group(1)
    if len(h) == 3:
        h = h[0] * 2 + h[1] * 2 + h[2] * 2
    return f'#{h.lower()}'


def resolve_headless_dither_palette(palette: Any) -> Optional[tuple]:
    """Resolves a headless `palette` option across custom `#hex[]`, comma-separated `#hex`, single `#hex`,
    `SHADER_PALETTES`, `PALETTES`, and `STUDIO_PALETTES`. Returns `(palette_name, colors_tuple)` or `None`."""
    if palette is None:
        return None
    if isinstance(palette, (list, tuple)):
        parsed = [c for c in (_normalize_hex6(x) if isinstance(x, str) else None for x in palette) if c is not None]
        if len(parsed) >= 2:
            return ('custom', tuple(parsed))
        if len(parsed) == 1:
            stops = single_color_to_five_stops(parsed[0])
            if stops is not None:
                return ('custom', stops)
        return None
    if not isinstance(palette, str):
        return None
    raw = palette.strip()
    if not raw:
        return None
    if ',' in raw:
        parsed = [c for c in (_normalize_hex6(part) for part in raw.split(',')) if c is not None]
        if len(parsed) >= 2:
            return ('custom', tuple(parsed))
    single_hex = _normalize_hex6(raw)
    if single_hex is not None:
        stops = single_color_to_five_stops(single_hex)
        if stops is not None:
            return ('custom', stops)
    lower = raw.lower()
    for key in (raw, lower):
        if key in SHADER_PALETTES or key in PALETTES:
            stops = resolve_shader_palette(key)
            if stops is not None and len(stops) >= 2:
                return ('custom', stops)
    for key in (raw, lower):
        if key in STUDIO_PALETTES:
            return (key, ())
    fallback_stops = resolve_shader_palette(raw)
    if fallback_stops is not None and len(fallback_stops) >= 2:
        return ('custom', fallback_stops)
    return None


def _grayscale_ramp_hex(steps: int) -> tuple:
    n = max(2, min(8, js_round(steps)))
    out = []
    for i in range(n):
        v = js_round((i / (n - 1)) * 255)
        out.append(f'#{v:02x}{v:02x}{v:02x}')
    return tuple(out)


def _pre_dither_oklab(data, width, height, channels, dw, dh, algorithm, light, pal, amount=1.0):
    """Downsamples (or copies) pixels to dw x dh RGBA and runs perceptual OKLab dither_pixels()."""
    rgba = bytearray(dw * dh * 4)
    ground = 255 if light else 0
    if dw == width and dh == height:
        for i in range(width * height):
            si, di = i * channels, i * 4
            r = data[si]
            g = data[si + 1] if channels >= 3 else r
            b = data[si + 2] if channels >= 3 else r
            a = data[si + 3] if channels == 4 else 255
            if a < 255:
                k = a / 255
                inv = 1 - k
                r = js_round(r * k + ground * inv)
                g = js_round(g * k + ground * inv)
                b = js_round(b * k + ground * inv)
            rgba[di], rgba[di + 1], rgba[di + 2], rgba[di + 3] = r, g, b, 255
    else:
        for y in range(dh):
            y0 = (y * height) // dh
            y1 = max(y0 + 1, ((y + 1) * height) // dh)
            for x in range(dw):
                x0 = (x * width) // dw
                x1 = max(x0 + 1, ((x + 1) * width) // dw)
                sr = sg = sb = 0.0
                cnt = 0
                for py in range(y0, y1):
                    for px in range(x0, x1):
                        si = (py * width + px) * channels
                        r = float(data[si])
                        g = float(data[si + 1]) if channels >= 3 else r
                        b = float(data[si + 2]) if channels >= 3 else r
                        if channels == 4:
                            a = data[si + 3]
                            if a < 255:
                                k = a / 255
                                inv = 1 - k
                                r = r * k + ground * inv
                                g = g * k + ground * inv
                                b = b * k + ground * inv
                        sr += r
                        sg += g
                        sb += b
                        cnt += 1
                di = (y * dw + x) * 4
                rgba[di] = js_round(sr / cnt)
                rgba[di + 1] = js_round(sg / cnt)
                rgba[di + 2] = js_round(sb / cnt)
                rgba[di + 3] = 255
    dither_pixels(
        rgba, dw, dh,
        algorithm=algorithm,
        palette=pal[0],
        colors=pal[1],
        color_space='oklab',
        linear=True,
        serpentine=True,
        amount=amount,
        threshold=0.5,
    )
    return bytes(rgba), dw, dh, 4


def _quantize_cell_colors_oklab(colors: bytes, columns: int, rows: int, algorithm: str, pal: tuple, amount: float) -> bytes:
    n = columns * rows
    cell_rgba = bytearray(n * 4)
    for i in range(n):
        cell_rgba[i * 4] = colors[i * 3]
        cell_rgba[i * 4 + 1] = colors[i * 3 + 1]
        cell_rgba[i * 4 + 2] = colors[i * 3 + 2]
        cell_rgba[i * 4 + 3] = 255
    dither_pixels(
        cell_rgba, columns, rows,
        algorithm=algorithm,
        palette=pal[0],
        colors=pal[1],
        color_space='oklab',
        linear=True,
        serpentine=True,
        amount=amount,
        threshold=0.5,
    )
    quant_colors = bytearray(n * 3)
    for i in range(n):
        quant_colors[i * 3] = cell_rgba[i * 4]
        quant_colors[i * 3 + 1] = cell_rgba[i * 4 + 1]
        quant_colors[i * 3 + 2] = cell_rgba[i * 4 + 2]
    return bytes(quant_colors)


def to_ascii_grid(pixels: Any, columns: Optional[float] = None, rows: Optional[float] = None, mode: str = 'shape', charset: Optional[str] = None,
                  background: str = 'dark', levels: str = 'auto', contrast: Optional[float] = 1, brightness: Optional[float] = 0,
                  gamma: Optional[float] = 1, dither: Any = None, previous: Optional[AsciiGrid] = None, sharpness: Optional[float] = 1.8,
                  color: bool = False, cell_aspect: Optional[float] = None, glyphs: Any = None, cols: Optional[float] = None,
                  palette: Any = None) -> AsciiGrid:
    """Converts pixels to a grid of characters. Pure, synchronous and deterministic.

    `pixels` has `data` (bytes, bytearray or a list of 0–255 values, row by row), `width`, `height` and `channels` (4 RGBA,
    the default, 3 RGB or 1 grey), as attributes or dict keys. `columns` (or alias `cols`) defaults to 80. `mode` 'shape'
    picks the character whose strokes best match each cell (and delegates Kanji/Katakana to measured 3×5 Unicode shapes);
    'tone' picks by brightness along `charset` (any of 31 named `CHARACTER_SETS` or a custom ramp). `dither` accepts
    True/'diffuse' (edge-aware Floyd–Steinberg), 'ordered' (8×8 Bayer), False/'none', or any of the 19 OKLab dither engines.
    """
    orig_data, orig_w, orig_h, orig_channels = _read_pixels(pixels, 'to_ascii_grid')
    columns, rows, cell_aspect, light, mode, contrast, brightness, gamma, diffuse, ordered, oklab_dither, want_color = grid_params(
        orig_w, orig_h, columns, rows, cell_aspect, background, mode, contrast, brightness, gamma, dither, color, charset=charset, cols=cols)

    # When mode == 'shape' and charset resolves to 'kanji' or 'katakana', delegate to measured 3x5 Unicode shape matching.
    raw_key = charset.strip().lower() if isinstance(charset, str) else ''
    resolved_charset = resolve_charset(charset)
    unicode_preset = None
    if mode == 'shape':
        if raw_key == 'kanji' or resolved_charset == CHARACTER_SETS['kanji']:
            unicode_preset = 'kanji'
        elif raw_key == 'katakana' or resolved_charset == CHARACTER_SETS['katakana']:
            unicode_preset = 'katakana'

    explicit_pal = resolve_headless_dither_palette(palette)
    effective_oklab_algo = oklab_dither
    effective_oklab_amount = 1.0
    effective_oklab_pal = None

    if oklab_dither is not None:
        if explicit_pal is not None:
            effective_oklab_pal = explicit_pal
        elif not want_color:
            cs_len = len(_split_cells(resolved_charset)) if resolved_charset else 8
            effective_oklab_pal = ('custom', _grayscale_ramp_hex(min(8, max(2, cs_len))))
        else:
            effective_oklab_pal = ('original', ())
    elif explicit_pal is not None:
        effective_oklab_pal = explicit_pal
        if ordered:
            effective_oklab_algo = 'bayer8'
            effective_oklab_amount = 1.0
        elif dither == 'diffuse' or dither is True:
            effective_oklab_algo = 'floyd-steinberg'
            effective_oklab_amount = 1.0
        else:
            effective_oklab_algo = 'bayer8'
            effective_oklab_amount = 0.0

    data, width, height, channels = orig_data, orig_w, orig_h, orig_channels
    if effective_oklab_algo is not None and effective_oklab_pal is not None:
        dw = columns if mode == 'tone' else min(orig_w, columns * GLYPH_COLS)
        dh = rows if mode == 'tone' else min(orig_h, rows * GLYPH_ROWS)
        data, width, height, channels = _pre_dither_oklab(
            orig_data, orig_w, orig_h, orig_channels, dw, dh,
            effective_oklab_algo, light, effective_oklab_pal, effective_oklab_amount,
        )

    suppress_cell_dither = (oklab_dither is not None) or (explicit_pal is not None and effective_oklab_amount > 0)

    if unicode_preset is not None:
        from .unicode_shapes import to_unicode_shape_grid
        result = to_unicode_shape_grid(
            {'data': data, 'width': width, 'height': height, 'channels': channels},
            columns=columns,
            rows=rows,
            preset=unicode_preset,
            cell_aspect=cell_aspect,
            background='light' if light else 'dark',
            levels=levels,
            contrast=contrast,
            brightness=brightness,
            gamma=gamma,
            sharpness=sharpness,
            dither=False if suppress_cell_dither else ('ordered' if ordered else 'diffuse' if diffuse else False),
            previous=previous,
            color=want_color,
        )
        if effective_oklab_algo is not None and effective_oklab_pal is not None and result.colors is not None:
            q_colors = _quantize_cell_colors_oklab(
                result.colors, columns, rows, effective_oklab_algo, effective_oklab_pal, effective_oklab_amount,
            )
            return AsciiGrid(result.columns, result.rows, result.lines, q_colors, result.background, result.cell_aspect, result.backgrounds, result.alpha)
        return result

    ground = 1 if light else 0
    rgb = _f32(3)

    def pixel(i, out):
        if channels == 1:
            r = g = b = _LINEAR[data[i]]
        else:
            r, g, b = _LINEAR[data[i]], _LINEAR[data[i + 1]], _LINEAR[data[i + 2]]
        if channels == 4:
            a = data[i + 3] / 255
            r, g, b = r * a + ground * (1 - a), g * a + ground * (1 - a), b * a + ground * (1 - a)
        out[0], out[1], out[2] = r, g, b

    cw, ch = width / columns, height / rows
    sw, sh = cw / GLYPH_COLS, ch / GLYPH_ROWS
    kx, ky = width / columns, height / rows
    blocks = kx.is_integer() and ky.is_integer() and kx <= 4 and ky <= 4 and (mode == 'tone' or (kx == 1 and ky == 1))
    cell_level = mode == 'tone' and blocks
    stride = 1 if cell_level else SUB
    tones = _f32(columns * rows * stride)
    cell_rgb = _f32(columns * rows * 3) if want_color else None
    if blocks:
        kx, ky = int(kx), int(ky)
        n = kx * ky
        for r in range(rows):
            for c in range(columns):
                red = green = blue = 0
                for y in range(ky):
                    for x in range(kx):
                        pixel(((r * ky + y) * width + c * kx + x) * channels, rgb)
                        red += rgb[0]
                        green += rgb[1]
                        blue += rgb[2]
                red /= n
                green /= n
                blue /= n
                v = to_perceptual(clamp01(0.2126 * red + 0.7152 * green + 0.0722 * blue))
                base = (r * columns + c) * stride
                for k in range(stride):
                    tones[base + k] = v
                if cell_rgb is not None:
                    at = (r * columns + c) * 3
                    cell_rgb[at], cell_rgb[at + 1], cell_rgb[at + 2] = red, green, blue
    elif sw >= 1 and sh >= 1:
        counts = _f32(len(tones))
        cell_counts = _f32(columns * rows) if cell_rgb is not None else None
        sub_x = [min(columns * GLYPH_COLS - 1, math.floor(x / sw)) for x in range(width)]
        sub_y = [min(rows * GLYPH_ROWS - 1, math.floor(y / sh)) for y in range(height)]
        col_at, col_cell = [0] * width, [0] * width
        for x in range(width):
            sx = sub_x[x]
            c = sx // GLYPH_COLS
            col_at[x], col_cell[x] = c * SUB + (sx - c * GLYPH_COLS), c
        step = max(1, math.floor(min(sw, sh) / 2))
        sample_shrink(data, width, height, channels, ground, columns, step, sub_y, col_at, col_cell, tones, counts, cell_rgb, cell_counts)
        finish_tones(tones, counts)
        if cell_rgb is not None:
            for i in range(len(cell_rgb)):
                cell_rgb[i] /= max(1, cell_counts[i // 3])
    else:
        w1 = width + 1
        tables = [[0.0] * (w1 * (height + 1)) for _ in range(4 if cell_rgb is not None else 1)]
        for y in range(height):
            rows4 = [0.0, 0.0, 0.0, 0.0]
            for x in range(width):
                pixel((y * width + x) * channels, rgb)
                at = (y + 1) * w1 + x + 1
                values = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2], rgb[0], rgb[1], rgb[2])
                for t, table in enumerate(tables):
                    rows4[t] += values[t]
                    table[at] = table[at - w1] + rows4[t]

        def box(table, x0, y0, x1, y1):
            a, b, c, d = math.floor(x0), math.floor(y0), math.ceil(x1), math.ceil(y1)
            a, b = max(0, min(width - 1, a)), max(0, min(height - 1, b))
            c, d = max(a + 1, min(width, c)), max(b + 1, min(height, d))
            return (table[d * w1 + c] - table[b * w1 + c] - table[d * w1 + a] + table[b * w1 + a]) / ((c - a) * (d - b))

        for r in range(rows):
            for c in range(columns):
                base = (r * columns + c) * SUB
                for sy in range(GLYPH_ROWS):
                    for sx in range(GLYPH_COLS):
                        x0, y0 = c * cw + sx * sw, r * ch + sy * sh
                        tones[base + sy * GLYPH_COLS + sx] = to_perceptual(clamp01(box(tables[0], x0, y0, x0 + sw, y0 + sh)))
                if cell_rgb is not None:
                    for k in range(3):
                        cell_rgb[(r * columns + c) * 3 + k] = box(tables[k + 1], c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)
    lo, hi = (0, 1) if levels == 'none' else levels_of(tones)
    table = glyph_table(glyphs)
    glyph_list, indices, tone_of, stroke_tone, fill, shape_mode, sharpness = prepare_match(charset, glyphs, sharpness, mode)
    target, sharpen = _f32(len(tones)), powered_table(sharpness)
    tone_cells = not shape_mode
    fill_targets(tones, target, lo, hi, contrast * TONE_CONTRAST if tone_cells else contrast, brightness, gamma if tone_cells else gamma * SHAPE_GAMMA, light)
    cells = (
        ((target if stride == 1 else cell_means(target, stride))
         if (oklab_dither is not None or (explicit_pal is not None and effective_oklab_amount > 0))
         else edge_sharpened(target if stride == 1 else cell_means(target, stride), columns, rows, TONE_EDGE))
        if tone_cells else target
    )
    prev = _get(previous, 'lines') if previous is not None and _get(previous, 'columns') == columns and _get(previous, 'rows') == rows else None
    lines, colors = match_cells(columns, rows, cells, glyph_list, indices, table.shape, table.weight, table, tone_of, stroke_tone, fill, shape_mode,
                                sharpness, sharpen, False if suppress_cell_dither else diffuse, False if suppress_cell_dither else ordered,
                                prev, cell_rgb if want_color else None, 1 if tone_cells else stride)
    if effective_oklab_algo is not None and effective_oklab_pal is not None and colors is not None and (mode == 'shape' or explicit_pal is not None):
        colors = _quantize_cell_colors_oklab(colors, columns, rows, effective_oklab_algo, effective_oklab_pal, effective_oklab_amount)
    return AsciiGrid(columns, rows, lines, colors, 'light' if light else 'dark', cell_aspect)


__all__: Sequence[str] = (
    'ASCII_SYMBOLS',
    'AsciiGrid',
    'CHARACTER_SETS',
    'CHARACTER_SET_LABELS',
    'glyph_ink',
    'is_wide_charset',
    'is_wide_glyph',
    'resolve_charset',
    'to_ascii_grid',
)
