# Port of engine/src/headless/blocks.ts
#
# Sub-cell modes: each character cell holds several pixels as dots or blocks, for the most detail a terminal, a README or a
# text field can show. `braille` 2 by 4 dots a cell, `half` (▀ ▄ █) 1 by 2, `quad` (▖ ▞ ▙ …) 2 by 2, `sextant` (🬀 … 2 by 3,
# Unicode's Symbols for Legacy Computing, in recent terminal fonts). With `color`, each cell is split into its lighter and
# darker pixels, which become its foreground and background colours (`colors` and `backgrounds`), as terminal image viewers
# draw; without, pixels are lit or not by tone, dithered.
import math
from array import array
from typing import Any, Optional

from .._js import js_pow, js_round, to_uint8
from .grid import AsciiGrid, _f32, _read_pixels, levels_of

LAYOUT = {'braille': (2, 4), 'half': (1, 2), 'quad': (2, 2), 'sextant': (2, 3)}
# Braille dot bits by (x, y) in the 2 by 4 cell.
BRAILLE = ((0x01, 0x08), (0x02, 0x10), (0x04, 0x20), (0x40, 0x80))
# Quadrants by bits (top-left 1, top-right 2, bottom-left 4, bottom-right 8).
QUAD = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'


# Sextants by bits (rows top to bottom, left then right: 1, 2, 4, 8, 16, 32). Unicode leaves out the four that already exist
# as space, left half, right half and full block.
def _sextants():
    out, code = [], 0x1fb00
    for bits in range(64):
        if bits == 0:
            out.append(' ')
        elif bits == 63:
            out.append('█')
        elif bits == 21:
            out.append('▌')
        elif bits == 42:
            out.append('▐')
        else:
            out.append(chr(code))
            code += 1
    return out


SEXTANT = _sextants()
BAYER = (0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5)
LINEAR = _f32(256)
for _i in range(256):
    _c = _i / 255
    LINEAR[_i] = _c / 12.92 if _c <= 0.04045 else js_pow((_c + 0.055) / 1.055, 2.4)
_LINEAR = LINEAR.tolist()


def to_srgb(v):
    return to_uint8(js_round(255 * (v * 12.92 if v <= 0.0031308 else 1.055 * js_pow(max(0, v), 1 / 2.4) - 0.055)))


def glyph_of(mode, bits):
    """The character for a cell's lit pixels (bit i is pixel i, row by row)."""
    if mode == 'half':
        return ' ' if bits == 0 else '▀' if bits == 1 else '▄' if bits == 2 else '█'
    if mode == 'quad':
        return QUAD[bits]
    if mode == 'sextant':
        return SEXTANT[bits]
    code = 0
    for y in range(4):
        for x in range(2):
            if bits & (1 << (y * 2 + x)):
                code |= BRAILLE[y][x]
    return chr(0x2800 + code)


def to_block_grid(pixels: Any, columns: Optional[float] = 80, rows: Optional[float] = None, cell_aspect: Optional[float] = 2,
                  mode: str = 'braille', color: bool = False, background: str = 'dark', dither: Any = 'diffuse', levels: str = 'auto',
                  threshold: Optional[float] = 0.5) -> AsciiGrid:
    """Pixels to a grid of sub-cell characters: `mode` 'braille' (2 by 4 dots a cell), 'half', 'quad' or 'sextant'. Pure and
    synchronous, like `to_ascii_grid`. `cell_aspect` defaults to 2 (a terminal's cells). Without colour, `dither` is
    'diffuse', 'ordered' or False (a plain `threshold`, 0–1)."""
    data, width, height, channels = _read_pixels(pixels, 'to_block_grid')
    mode = mode or 'braille'
    if mode not in LAYOUT:
        raise ValueError(f'unknown block mode {mode!r}')
    sx, sy = LAYOUT[mode]
    columns = max(1, js_round(80 if columns is None else columns))
    cell_aspect = cell_aspect if cell_aspect and cell_aspect > 0 else 2
    rows = max(1, js_round(rows if rows is not None else (columns * (height / width)) / cell_aspect))
    light, color = background == 'light', bool(color)
    pw, ph = columns * sx, rows * sy
    n = pw * ph
    # Each sub-pixel the average light of its box of picture pixels (transparency shows the ground).
    red, green, blue, count = _f32(n), _f32(n), _f32(n), _f32(n)
    cover = _f32(n) if channels == 4 else None
    ground = 1 if light else 0
    lin = _LINEAR
    column_of = [min(pw - 1, (x * pw) // width) for x in range(width)]
    for y in range(height):
        py = min(ph - 1, (y * ph) // height)
        row_base = py * pw
        i = y * width * channels
        for x in range(width):
            p = row_base + column_of[x]
            if channels == 1:
                r = g = b = lin[data[i]]
            else:
                r, g, b = lin[data[i]], lin[data[i + 1]], lin[data[i + 2]]
            if channels == 4:
                a = data[i + 3] / 255
                r, g, b = r * a + ground * (1 - a), g * a + ground * (1 - a), b * a + ground * (1 - a)
                cover[p] += a
            red[p] += r
            green[p] += g
            blue[p] += b
            count[p] += 1
            i += channels
    # A picture smaller than the grid's sub-pixels leaves some with no pixel in them: they take the pixel under their centre.
    for py in range(ph):
        for px in range(pw):
            p = py * pw + px
            if count[p]:
                continue
            x, y = min(width - 1, math.floor(((px + 0.5) * width) / pw)), min(height - 1, math.floor(((py + 0.5) * height) / ph))
            i = (y * width + x) * channels
            if channels == 1:
                r = g = b = lin[data[i]]
            else:
                r, g, b = lin[data[i]], lin[data[i + 1]], lin[data[i + 2]]
            if channels == 4:
                a = data[i + 3] / 255
                r, g, b = r * a + ground * (1 - a), g * a + ground * (1 - a), b * a + ground * (1 - a)
                cover[p] = a
            red[p], green[p], blue[p], count[p] = r, g, b, 1
    tone = _f32(n)
    for p in range(n):
        k = max(1, count[p])
        red[p] /= k
        green[p] /= k
        blue[p] /= k
        lum = 0.2126 * red[p] + 0.7152 * green[p] + 0.0722 * blue[p]
        tone[p] = lum * 12.92 if lum <= 0.0031308 else 1.055 * js_pow(lum, 1 / 2.4) - 0.055
    lines = []
    fg = bytearray(columns * rows * 3) if color else None
    bg = bytearray(columns * rows * 3) if color and mode != 'braille' else None
    cell_aspect_out = cell_aspect
    if color and mode != 'braille':
        # Two colours a cell: the pixels above the cell's mean tone light the glyph in their mean colour; the rest are the
        # background, in theirs. A cell the picture does not cover at all is left empty and unpainted.
        alpha = None
        for r in range(rows):
            line = ''
            for c in range(columns):
                if cover is not None:
                    covered = seen = 0
                    for y in range(sy):
                        for x in range(sx):
                            p = (r * sy + y) * pw + c * sx + x
                            covered += cover[p]
                            seen += count[p]
                    share = covered / seen if seen else 0
                    if share < 1 - 1e-6:
                        # Partly covered (an edge of the picture): the covered pixels make the glyph, in their own colour,
                        # and the rest of the cell is left unpainted, so the edge is crisp on any ground. Not covered at
                        # all: an empty cell.
                        if alpha is None:
                            alpha = bytearray(b'\xff' * (columns * rows))
                        at, cell = (r * columns + c) * 3, r * columns + c
                        bits = on = 0
                        sr = sg = sb = 0
                        for y in range(sy):
                            for x in range(sx):
                                p = (r * sy + y) * pw + c * sx + x
                                a = cover[p] / count[p] if count[p] else 0
                                if a < 0.5:
                                    continue
                                bits |= 1 << (y * sx + x)
                                on += 1
                                # The pixel's own colour, without the ground it was laid over.
                                sr += (red[p] - ground * (1 - a)) / a
                                sg += (green[p] - ground * (1 - a)) / a
                                sb += (blue[p] - ground * (1 - a)) / a
                        if not on:
                            alpha[cell] = 0
                            fill = 255 if light else 0
                            fg[at:at + 3] = bg[at:at + 3] = bytes((fill, fill, fill))
                            line += ' '
                            continue
                        alpha[cell] = max(1, min(254, js_round(share * 255)))
                        fg[at] = bg[at] = to_srgb(sr / on)
                        fg[at + 1] = bg[at + 1] = to_srgb(sg / on)
                        fg[at + 2] = bg[at + 2] = to_srgb(sb / on)
                        line += glyph_of(mode, bits)
                        continue
                mean = 0
                for y in range(sy):
                    for x in range(sx):
                        mean += tone[(r * sy + y) * pw + c * sx + x]
                mean /= sx * sy
                bits = on = 0
                sums = [0, 0, 0, 0, 0, 0]
                for y in range(sy):
                    for x in range(sx):
                        p = (r * sy + y) * pw + c * sx + x
                        lit = tone[p] > mean
                        if lit:
                            bits |= 1 << (y * sx + x)
                            on += 1
                        o = 0 if lit else 3
                        sums[o] += red[p]
                        sums[o + 1] += green[p]
                        sums[o + 2] += blue[p]
                off, at = sx * sy - on, (r * columns + c) * 3
                # A flat cell: one colour, drawn as a full block.
                if not on:
                    bits = (1 << (sx * sy)) - 1
                    for k in range(3):
                        fg[at + k] = to_srgb(sums[3 + k] / off)
                        bg[at + k] = fg[at + k]
                else:
                    for k in range(3):
                        fg[at + k] = to_srgb(sums[k] / on)
                        bg[at + k] = to_srgb(sums[3 + k] / off) if off else fg[at + k]
                line += glyph_of(mode, bits)
            lines.append(line)
        return AsciiGrid(columns, rows, lines, bytes(fg), 'light' if light else 'dark', cell_aspect_out, bytes(bg),
                         bytes(alpha) if alpha is not None else None)
    # One colour: each pixel lit by tone, after levels, dithered.
    lo, hi = (0, 1) if levels == 'none' else levels_of(tone)
    span = 1 / max(hi - lo, 1e-3)
    want = array('f', [1 - t if light else t for t in (min(1, max(0, (v - lo) * span)) for v in tone)])
    threshold = 0.5 if threshold is None else threshold
    dither = 'diffuse' if dither is None or dither is True else dither
    lit = bytearray(n)
    for y in range(ph):
        for x in range(pw):
            p = y * pw + x
            v = want[p]
            cut = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 if dither == 'ordered' else threshold
            on = 1 if v > cut else 0
            lit[p] = on
            if dither == 'diffuse':
                error = v - on
                if x + 1 < pw:
                    want[p + 1] += error * 7 / 16
                if y + 1 < ph:
                    if x > 0:
                        want[p + pw - 1] += error * 3 / 16
                    want[p + pw] += error * 5 / 16
                    if x + 1 < pw:
                        want[p + pw + 1] += error / 16
    for r in range(rows):
        line = ''
        for c in range(columns):
            bits = on = 0
            sums = [0, 0, 0]
            for y in range(sy):
                for x in range(sx):
                    p = (r * sy + y) * pw + c * sx + x
                    if lit[p]:
                        bits |= 1 << (y * sx + x)
                        on += 1
                        sums[0] += red[p]
                        sums[1] += green[p]
                        sums[2] += blue[p]
            if fg is not None:
                # Braille in colour: the dots in the mean colour of the pixels they stand for.
                at = (r * columns + c) * 3
                for k in range(3):
                    fg[at + k] = to_srgb(sums[k] / on) if on else 0
            line += glyph_of(mode, bits)
        lines.append(line)
    return AsciiGrid(columns, rows, lines, bytes(fg) if fg is not None else None, 'light' if light else 'dark', cell_aspect_out)
