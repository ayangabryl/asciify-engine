# Port of engine/src/headless/grid.ts
#
# Pixels in, characters out, with no dependencies. JavaScript's Float32Array buffers are array('f') here (a store rounds to
# float32, a read gives the float32 back as a double, as in JavaScript); plain numbers and Float64Arrays are Python floats.
# The arithmetic runs in the same order, so the same pixels and options give the same characters and colours.
import math
from array import array
from base64 import b64decode
from bisect import bisect_left
from dataclasses import dataclass
from functools import reduce
from operator import add
from typing import Any, Optional, Sequence

from .._js import js_pow, js_round, to_uint8
from .glyph_table import GLYPH_CELL_ASPECT, GLYPH_CHARS, GLYPH_COLS, GLYPH_COVERAGE, GLYPH_INK, GLYPH_ROWS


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
# Matching weights, tuned on photos, line art and type against an SSIM score of the result (see the engine's bench/): how much
# a sub-cell counts by how much ink glyphs can put there, the structure below which a cell takes a fill character, the extra
# cost of ink where the picture is dark, the softening between neighbouring sub-cells, the weight of tone against shape, and
# the cost of matching a glyph a third of a cell off centre.
DIM_WEIGHT, STRUCTURE, EXTRA_INK, SOFTEN, TONE_WEIGHT, SHIFT_COST = 2, 0.15, 1, 0.5, 256, 0.15
# How much worse a kept character (see `previous`) may be than the best one, in shape cells and in fill cells.
KEEP_MARGIN, KEEP_TONE, FILL_ALL, INK_SCALE, STROKE_LIFT = 1.6, 0.1, 'symbols', 1.45, 0.5
# Shape mode's tone curve under the caller's `gamma`: targets are perceptual, but a glyph's light adds up as light, so at a
# distance mid tones read too bright unless they are asked a little darker.
SHAPE_GAMMA = 0.75
# Tone mode reads each cell's tone a little steeper (contrast) and pushed away from its eight neighbours' (an unsharp mask a
# cell wide), so edges and strokes stay crisp where a glyph cannot follow them by shape.
TONE_CONTRAST, TONE_EDGE = 1.15, 0.75
# The sharper edges change more cells between frames, so with `previous` a tone cell keeps its character over a wider margin.
TONE_KEEP = 1.5
BAYER = (0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5)


def soften(v, at, out, amount):
    """Spreads each sub-cell a little into its neighbours across and down (weight `amount` shared between the two), so a
    stroke a third of a cell off centre still matches the glyph with that stroke centred. Applied alike to glyphs and to
    the picture."""
    if amount <= 0:
        for k in range(SUB):
            out[k] = v[at + k]
        return
    side = amount / 4
    for y in range(GLYPH_ROWS):
        for x in range(GLYPH_COLS):
            this = v[at + y * GLYPH_COLS + x]
            left = v[at + y * GLYPH_COLS + x - 1] if x > 0 else this
            right = v[at + y * GLYPH_COLS + x + 1] if x < GLYPH_COLS - 1 else this
            up = v[at + (y - 1) * GLYPH_COLS + x] if y > 0 else this
            down = v[at + (y + 1) * GLYPH_COLS + x] if y < GLYPH_ROWS - 1 else this
            out[y * GLYPH_COLS + x] = this * (1 - amount) + (left + right + up + down) * side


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
    # Shape vectors: each sub-cell scaled by the most ink any glyph puts there, so a flat patch of the picture asks for an
    # even glyph and a bright stroke asks for the glyph with that stroke, though no glyph inks the whole top or bottom of its
    # cell.
    count = len(GLYPH_CHARS)
    shape = _f32(len(coverage))
    # How much any glyph can ink each sub-cell: the bands above capitals and below the baseline hold little but accents and
    # descenders, so a mismatch there counts for less (a line running through the whole cell still reads as `|`).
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
    # Each glyph's shape is then scaled to its own peak: a stroke is compared as a stroke, however thin the font draws it,
    # and how much ink a glyph carries is weighed separately by its tone.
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
    """The glyph side of the shape score, laid out for a dot product: for every glyph and each of the three shifts, its
    weighted ink per part and the sum of its weighted ink squared. With the extra-ink cost at 1 the score is
    sum(w * (ink - t)^2) = sum(w * ink^2) - 2 * dot(w * ink, t) + sum(w * t^2), so a cell is three short dot products a glyph."""
    if t.shifted is not None:
        return t.shifted
    count = len(GLYPH_CHARS)
    ink, square = _f32(count * 3 * SUB), _f32(count * 3)
    for g in range(count):
        for s in range(3):
            shift, at = s - 1, (g * 3 + s) * SUB
            sq = 0
            for y in range(GLYPH_ROWS):
                for x in range(GLYPH_COLS):
                    frm, k = x - shift, y * GLYPH_COLS + x
                    v = 0 if frm < 0 or frm >= GLYPH_COLS else t.shape[g * SUB + y * GLYPH_COLS + frm]
                    ink[at + k] = t.weight[k] * v
                    sq += t.weight[k] * v * v
            square[g * 3 + s] = sq
    t.shifted = (ink, square)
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
    """Adds every `step`-th pixel's light to the sub-cell (and the cell colour) it falls in. Each pixel row is summed into one
    small row of sub-cells first and added to the grid once, and how many pixels each sub-cell took is counted by row and
    column rather than pixel by pixel."""
    offset, sub_columns = step >> 1, columns * GLYPH_COLS
    # Sub-cell column of each sampled pixel, and how many sampled pixels each sub-cell column and sub-cell row holds.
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
    # Where each sub-cell column lands in the grid's buffer, from the start of its row.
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
                    row_sum[sx] += lum_r[v] + lum_g[v] + lum_b[v]
            else:
                for v, sx, cell in zip(values, sxs, cells3):
                    row_sum[sx] += lum_r[v] + lum_g[v] + lum_b[v]
                    red = lin[v]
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
            a = alpha / 255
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
    """How far glyph `at` (its index times SUB in the shape table) is from the cell's softened target: tried centred and a
    third of a cell to either side (at a small cost), so a stroke off centre still matches the glyph drawn with it centred.
    Ink where the picture is dark costs more than ink missing where it is bright: stray bars read as noise. Stops once past
    `limit`. (The matcher takes the faster dot product while EXTRA_INK is 1, as tuned.)"""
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


def spread_error(target, columns, rows, c, r, error, stride):
    """Hands the tone a cell could not show to the cells still to come, spread evenly over their sub-cells (Floyd–Steinberg)."""
    if c + 1 < columns:
        at, e = (r * columns + c + 1) * stride, error * (7 / 16)
        for k in range(at, at + stride):
            target[k] += e
    if r + 1 >= rows:
        return
    nxt = (r + 1) * columns
    if c > 0:
        at, e = (nxt + c - 1) * stride, error * (3 / 16)
        for k in range(at, at + stride):
            target[k] += e
    at, e = (nxt + c) * stride, error * (5 / 16)
    for k in range(at, at + stride):
        target[k] += e
    if c + 1 < columns:
        at, e = (nxt + c + 1) * stride, error * (1 / 16)
        for k in range(at, at + stride):
            target[k] += e


def _fast_rows(t):
    """shifted_table per glyph: the three shifts' weighted ink as tuples, and their squares, for fast_score_of."""
    ink, square = shifted_table(t)
    ink = ink.tolist()
    t.fast = [tuple((tuple(ink[(g * 3 + s) * SUB:(g * 3 + s + 1) * SUB]), square[g * 3 + s]) for s in range(3)) for g in range(len(GLYPH_CHARS))]
    return t.fast


def fast_score_of(rows, soft, glyph, soft_square):
    """The shape score from shifted_table: three dot products, the best of the shifts."""
    s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14 = soft
    score = math.inf
    for s, (ink, square) in enumerate(rows[glyph]):
        if s != 1 and not SHIFT_COST:
            continue
        i0, i1, i2, i3, i4, i5, i6, i7, i8, i9, i10, i11, i12, i13, i14 = ink
        dot = (i0 * s0 + i1 * s1 + i2 * s2 + i3 * s3 + i4 * s4 + i5 * s5 + i6 * s6 + i7 * s7 + i8 * s8 + i9 * s9
               + i10 * s10 + i11 * s11 + i12 * s12 + i13 * s13 + i14 * s14)
        v = square - 2 * dot + soft_square + (SHIFT_COST if s != 1 else 0)
        if v < score:
            score = v
    return score


def match_cells(columns, rows, target, glyphs, indices, shape, weight, table, tone_of, stroke_tone, fill, shape_mode, sharpness, sharpen,
                diffuse, ordered, previous, cell_rgb, stride):
    """Picks every cell's character. Flat cells take a fill character by tone (nearest, or ordered between the two around
    it); cells with structure are matched by shape among the glyphs near their tone."""
    out = []
    colors = bytearray(columns * rows * 3) if cell_rgb is not None else None
    soft_target = _f32(SUB)
    in_fill = [False] * len(glyphs)
    for g in fill:
        in_fill[g] = True
    # Glyphs in order of tone, so each cell scans outward from the tone it wants and stops on a side once the tone term alone
    # costs more than the best match so far: the same answer as trying every glyph, in a fraction of the work.
    by_tone = sorted(range(len(indices)), key=lambda g: stroke_tone[g])
    tone_sorted = [stroke_tone[g] for g in by_tone]
    glyph_index = {char: g for g, char in enumerate(glyphs)}
    picked = [0] * columns
    keep_tone = KEEP_TONE if shape_mode else KEEP_TONE * TONE_KEEP
    # The branch-free score (see shifted_table) whenever ink over and ink missing cost the same, as tuned.
    fast_shape = shape_mode and EXTRA_INK == 1
    fast = (table.fast or _fast_rows(table)) if fast_shape else None
    # The fill characters sorted by tone (ties in fill order), so a flat cell finds its neighbours by binary search: the same
    # characters a scan of the whole fill ramp would pick, in a few steps instead of one per character.
    fill_order = [-1] * len(glyphs)
    for i, g in enumerate(fill):
        if fill_order[g] < 0:
            fill_order[g] = i
    sorted_fill = sorted(fill, key=lambda g: (tone_of[g], fill_order[g]))
    sorted_tone = [tone_of[g] for g in sorted_fill]
    last = len(sorted_fill) - 1

    def run_start(i):
        """Index of the first character in the run of equal tones that ends at `i`."""
        while i > 0 and sorted_tone[i - 1] == sorted_tone[i]:
            i -= 1
        return i

    sub_range = range(SUB)
    for r in range(rows):
        prev_line = list(previous[r]) if previous is not None and r < len(previous) and previous[r] else None
        for c in range(columns):
            base = (r * columns + c) * stride
            cell = target[base:base + stride].tolist()
            cell = [0 if v < 0 else 1 if v > 1 else v for v in cell]
            want = reduce(add, cell, 0) / stride
            most = max(0, max(cell))
            best, spread2, best_score = 0, 0, math.inf
            if shape_mode:
                for v in cell:
                    d = v - want
                    spread2 += d * d
            structured = shape_mode and math.sqrt(spread2 / SUB) > STRUCTURE * (want + 0.08)
            keep = glyph_index.get(prev_line[c]) if prev_line is not None and c < len(prev_line) else None
            if structured:
                # Sharpen the cell's own contrast so a soft edge still reads as a stroke on one side, then take the
                # nearest glyph.
                if sharpness > 1 and most > 0:
                    sharpened = []
                    for v in cell:
                        x = (v / most) * 1024
                        i = int(x)
                        sharpened.append(most * (sharpen[i] + (sharpen[i + 1] - sharpen[i]) * (x - i)))
                    cell = array('f', sharpened)
                soften(cell, 0, soft_target, SOFTEN)
                peak = 1e-6
                for v in soft_target:
                    if v > peak:
                        peak = v
                soft = array('f', [v / peak for v in soft_target]).tolist()
                soft_square = 0
                if fast_shape:
                    for k in sub_range:
                        soft_square += weight[k] * soft[k] * soft[k]
                hi = bisect_left(tone_sorted, want)
                lo = hi - 1
                lo_open, hi_open = lo >= 0, hi < len(by_tone)
                while lo_open or hi_open:
                    # Take whichever side is nearer in tone next.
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
                    score = tone_cost + (fast_score_of(fast, soft, indices[g], soft_square) if fast_shape
                                         else shape_score_at(indices[g] * SUB, soft, shape, weight, best_score - tone_cost))
                    if score < best_score:
                        best_score, best = score, g
                    if use_lo:
                        lo -= 1
                        lo_open = lo >= 0
                    else:
                        hi += 1
                        hi_open = hi < len(by_tone)
                # With the previous frame given, a cell keeps its character while that is still nearly as good: still
                # footage stays still instead of trading between near-equal glyphs.
                if keep is not None and keep != best:
                    miss = stroke_tone[keep] - want
                    kept = TONE_WEIGHT * miss * miss + (fast_score_of(fast, soft, indices[keep], soft_square) if fast_shape
                                                        else shape_score_at(indices[keep] * SUB, soft, shape, weight, math.inf))
                    if kept <= best_score + KEEP_MARGIN:
                        best = keep
            elif ordered:
                # Ordered dithering: between the fill characters just below and just above the tone, the cell's place in a
                # 4×4 pattern decides, in proportion to how close the tone is to each. Smooth gradients without the
                # frame-to-frame churn of error diffusion, and exact black or white stay exact.
                # The nearest fill tone at or below the cell's, and at or above it (the first in fill order among equal tones).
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
                    best = hi if span and (want - tone_of[lo]) / span > (BAYER[(r & 3) * 4 + (c & 3)] + 0.5) / 16 else lo
                # An empty cell is always empty: no character is kept over nothing.
                if keep is not None and keep != best and want > 0 and in_fill[keep] and abs(tone_of[keep] - want) <= keep_tone:
                    best = keep
            else:
                # The nearest fill tone either side; on a tie, the one that comes first in fill order, as a scan would choose.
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
                spread_error(target, columns, rows, c, r, want - (stroke_tone if structured else tone_of)[best], stride)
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
    """The 2nd and 98th percentile tones (on a 256-step histogram), or the full range for a nearly flat picture."""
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
    # By character, as the engine reads a charset (Array.from), and the default characters for an empty one.
    pool = list(charset or GLYPH_CHARS)
    known = [char for char in pool if char in GLYPH_CHARS]
    glyphs = list(dict.fromkeys(pool if mode != 'shape' else known if len(known) >= 2 else list(GLYPH_CHARS)))
    indices = [GLYPH_CHARS.index(char) if char in GLYPH_CHARS else -1 for char in glyphs]
    all_known = all(i >= 0 for i in indices)
    sharpness = _finite(sharpness, 1.6, 1, 4)
    shape_mode = mode == 'shape' and all_known
    # Flat cells, with no structure inside, take a fill character by tone; only cells with an edge or a stroke are matched by
    # shape. The fill ramp is the classic one, kept to the characters the charset allows.
    fill_set = None if FILL_ALL == 'all' else FILL_SYMBOLS if FILL_ALL == 'symbols' else FILL
    every = list(range(len(glyphs)))
    fill = [g for g in every if glyphs[g] in fill_set] if shape_mode and fill_set else every
    if len(fill) < 2:
        fill = every
    # Every glyph's tone on the target's 0–1 scale: its ink as a share of the densest fill character's. A ramp with
    # characters the table does not know keeps the given order, evenly spaced. The tone scale is the classic fill ramp's (its
    # densest is @), whichever characters fill flat cells.
    ramp = [g for g in every if glyphs[g] in FILL] if shape_mode else fill
    fill_top = max([*(mean[indices[g]] if all_known else 0 for g in (ramp or fill)), 1e-6]) * (INK_SCALE if shape_mode else 1)
    tone_of = [mean[index] / fill_top if all_known else g / max(1, len(glyphs) - 1) for g, index in enumerate(indices)]
    # Cells with a stroke in them weigh tone on the unstretched scale (INK_SCALE fills flat areas fuller; on a stroke it
    # would trade the stroke's shape for ink).
    stroke_tone = [t * (js_pow(INK_SCALE, STROKE_LIFT) if shape_mode else 1) for t in tone_of]
    return glyphs, indices, tone_of, stroke_tone, fill, shape_mode, sharpness


def grid_params(width, height, columns, rows, cell_aspect, background, mode, contrast, brightness, gamma, dither, color):
    """The grid size and tone settings the options ask for."""
    cell_aspect = _finite(cell_aspect, GLYPH_CELL_ASPECT, 0.25, 8)
    columns = js_round(_finite(columns, 80, 1, 2000))
    rows = js_round(_finite(rows, max(1, js_round(columns * (height / width) / cell_aspect)), 1, 2000))
    light = background == 'light'
    mode = 'tone' if mode == 'tone' else 'shape'
    contrast, brightness, gamma = _finite(contrast, 1, 0, 3), _finite(brightness, 0, -1, 1), _finite(gamma, 1, 0.1, 5)
    dither = 'diffuse' if dither is None else dither
    diffuse, ordered = dither is True or dither == 'diffuse', dither == 'ordered'
    return int(columns), int(rows), cell_aspect, light, mode, contrast, brightness, gamma, diffuse, ordered, bool(color)


def to_ascii_grid(pixels: Any, columns: Optional[float] = 80, rows: Optional[float] = None, mode: str = 'shape', charset: Optional[str] = None,
                  background: str = 'dark', levels: str = 'auto', contrast: Optional[float] = 1, brightness: Optional[float] = 0,
                  gamma: Optional[float] = 1, dither: Any = 'diffuse', previous: Optional[AsciiGrid] = None, sharpness: Optional[float] = 1.6,
                  color: bool = False, cell_aspect: Optional[float] = GLYPH_CELL_ASPECT, glyphs: Any = None) -> AsciiGrid:
    """Converts pixels to a grid of characters. Pure, synchronous and deterministic.

    `pixels` has `data` (bytes, bytearray or a list of 0–255 values, row by row), `width`, `height` and `channels` (4 RGBA,
    the default, 3 RGB or 1 grey), as attributes or dict keys. `mode` 'shape' picks the character whose strokes best match
    each cell; 'tone' picks by brightness along `charset`. `dither` True or 'diffuse' (Floyd–Steinberg), 'ordered' (steady
    from frame to frame) or False. `previous` is the grid this one follows, such as the last frame of a video: a cell keeps
    its character while that is still nearly as good a match. `glyphs` is a measured font table ({'coverage': 95 × 15
    values 0–255, 'ink': 95 values 0–1}) from the JavaScript engine's measureGlyphs().
    """
    data, width, height, channels = _read_pixels(pixels, 'to_ascii_grid')
    columns, rows, cell_aspect, light, mode, contrast, brightness, gamma, diffuse, ordered, want_color = grid_params(
        width, height, columns, rows, cell_aspect, background, mode, contrast, brightness, gamma, dither, color)

    # Each pixel as linear light, transparent pixels showing the ground the text sits on.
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

    # Average light per sub-cell (and colour per cell). Shrinking, as is usual, every pixel is added to the sub-cell it falls
    # in, in one pass; enlarging (sub-cells under a pixel) reads boxes from summed-area tables instead.
    cw, ch = width / columns, height / rows
    sw, sh = cw / GLYPH_COLS, ch / GLYPH_ROWS
    # Tone mode with a pixel a cell works a cell at a time: every part of a cell would hold the same value, so levels,
    # targets and dithering come out the same with one value a cell. The same for a few whole pixels a cell: each cell
    # averages its block.
    kx, ky = width / columns, height / rows
    blocks = kx.is_integer() and ky.is_integer() and kx <= 4 and ky <= 4 and (mode == 'tone' or (kx == 1 and ky == 1))
    cell_level = mode == 'tone' and blocks
    stride = 1 if cell_level else SUB
    tones = _f32(columns * rows * stride)
    cell_rgb = _f32(columns * rows * 3) if want_color else None
    if blocks:
        # A frame drawn down to the grid, at one pixel a cell or a small whole block: each cell is its block's light, in
        # every part of it.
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
        # Where each pixel column lands: its sub-cell's offset within the row of cells.
        col_at, col_cell = [0] * width, [0] * width
        for x in range(width):
            sx = sub_x[x]
            c = sx // GLYPH_COLS
            col_at[x], col_cell[x] = c * SUB + (sx - c * GLYPH_COLS), c
        # Sub-cells four or more pixels across are averaged from every second pixel each way: a quarter of the reads, the
        # same picture.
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
    # What each sub-cell asks for, 0–1: light on dark wants ink where the picture is bright, dark on light where it is dark.
    table = glyph_table(glyphs)
    glyph_list, indices, tone_of, stroke_tone, fill, shape_mode, sharpness = prepare_match(charset, glyphs, sharpness, mode)
    target, sharpen = _f32(len(tones)), powered_table(sharpness)
    # Matched as seen: a share of the densest fill character's light, on the perceptual scale. Tone mode only ever reads a
    # cell's average, so it works a cell at a time, with edges sharpened.
    tone_cells = not shape_mode
    fill_targets(tones, target, lo, hi, contrast * TONE_CONTRAST if tone_cells else contrast, brightness, gamma if tone_cells else gamma * SHAPE_GAMMA, light)
    cells = edge_sharpened(target if stride == 1 else cell_means(target, stride), columns, rows, TONE_EDGE) if tone_cells else target
    prev = _get(previous, 'lines') if previous is not None and _get(previous, 'columns') == columns and _get(previous, 'rows') == rows else None
    lines, colors = match_cells(columns, rows, cells, glyph_list, indices, table.shape, table.weight, table, tone_of, stroke_tone, fill, shape_mode,
                                sharpness, sharpen, diffuse, ordered, prev, cell_rgb if want_color else None, 1 if tone_cells else stride)
    return AsciiGrid(columns, rows, lines, colors, 'light' if light else 'dark', cell_aspect)


__all__: Sequence[str] = ('AsciiGrid', 'ASCII_SYMBOLS', 'glyph_ink', 'to_ascii_grid')
