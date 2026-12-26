# Port of engine/src/headless/format.ts
#
# A grid as plain text, terminal colour (24-bit truecolor or OKLab-matched xterm-256), SVG (with vectorized
# block elements, octants, braille dots and box-drawing strokes), or HTML. All strings, no dependencies.
import math
import re
from array import array
from typing import Optional, Sequence

from .._js import js_cbrt, js_pow, js_round, number, to_fixed, trim
from ..diagram.width import grapheme_width, graphemes
from .blocks import OCTANT_MAP

_PLAIN_ASCII = re.compile(r'^[\x20-\x7e]*$')


def grid_to_text(grid) -> str:
    """The grid as plain text, rows joined by newlines."""
    return '\n'.join(grid.lines)


def cells_of(line):
    """A row's characters, one per cell: grapheme clusters, so sextants, octants and emoji count as one cell."""
    return list(line) if _PLAIN_ASCII.match(line) else graphemes(line)


_CUBE_VALS = (0, 95, 135, 175, 215, 255)
_FMT_LIN = array('f', [
    (i / 255) / 12.92 if (i / 255) <= 0.04045 else js_pow(((i / 255) + 0.055) / 1.055, 2.4)
    for i in range(256)
]).tolist()


def _rgb_to_oklab3(r8, g8, b8):
    r, g, b = _FMT_LIN[r8 & 255], _FMT_LIN[g8 & 255], _FMT_LIN[b8 & 255]
    l = js_cbrt(max(0.0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b))
    m = js_cbrt(max(0.0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b))
    s = js_cbrt(max(0.0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b))
    return (
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    )


def _build_xterm_lab():
    buf = array('f', bytes(4 * 240 * 3))
    for ri in range(6):
        for gi in range(6):
            for bi in range(6):
                idx = ri * 36 + gi * 6 + bi
                lv, av, bv = _rgb_to_oklab3(_CUBE_VALS[ri], _CUBE_VALS[gi], _CUBE_VALS[bi])
                buf[idx * 3] = lv
                buf[idx * 3 + 1] = av
                buf[idx * 3 + 2] = bv
    for k in range(24):
        v = 8 + k * 10
        idx = 216 + k
        lv, av, bv = _rgb_to_oklab3(v, v, v)
        buf[idx * 3] = lv
        buf[idx * 3 + 1] = av
        buf[idx * 3 + 2] = bv
    return buf.tolist()


_XTERM_LAB = _build_xterm_lab()


def _cube_floor(v):
    return 0 if v < 95 else 1 if v < 135 else 2 if v < 175 else 3 if v < 215 else 4 if v < 255 else 5


def nearest_ansi256(r, g, b):
    """Perceptual OKLab nearest xterm-256 index across both the 6×6×6 colour cube and 24-step greyscale ramp."""
    lv, av, bv = _rgb_to_oklab3(r, g, b)
    r0, g0, b0 = _cube_floor(r), _cube_floor(g), _cube_floor(b)
    r1, g1, b1 = min(5, r0 + 1), min(5, g0 + 1), min(5, b0 + 1)
    best_idx = 0
    best_d = math.inf
    xlab = _XTERM_LAB
    for dr in (0, 1) if r1 > r0 else (0,):
        ri = r1 if dr else r0
        for dg in (0, 1) if g1 > g0 else (0,):
            gi = g1 if dg else g0
            for db in (0, 1) if b1 > b0 else (0,):
                bi = b1 if db else b0
                idx = ri * 36 + gi * 6 + bi
                o = idx * 3
                dl = lv - xlab[o]
                da = av - xlab[o + 1]
                db_ = bv - xlab[o + 2]
                d = dl * dl + da * da + db_ * db_
                if d < best_d:
                    best_d = d
                    best_idx = idx
    gray_avg = (r + g + b) / 3
    gk = max(0, min(23, js_round((gray_avg - 8) / 10)))
    for dk in (-1, 0, 1):
        k = gk + dk
        if 0 <= k <= 23:
            idx = 216 + k
            o = idx * 3
            dl = lv - xlab[o]
            da = av - xlab[o + 1]
            db_ = bv - xlab[o + 2]
            d = dl * dl + da * da + db_ * db_
            if d < best_d:
                best_d = d
                best_idx = idx
    return 16 + best_idx


def _ansi(mode, colors, at, layer):
    if mode == 'truecolor':
        return f'{layer};2;{colors[at]};{colors[at + 1]};{colors[at + 2]}'
    return f'{layer};5;{nearest_ansi256(colors[at], colors[at + 1], colors[at + 2])}'


def grid_to_ansi(grid, color=None) -> str:
    """The grid for a terminal: each run of one colour opened once, the colour reset at the end of every row. `color`
    'truecolor' (24-bit, the default when the grid has colours), '256' (OKLab-matched xterm-256), or False for none."""
    backs, colors, alpha = getattr(grid, 'backgrounds', None), grid.colors, getattr(grid, 'alpha', None)
    mode = ('truecolor' if colors is not None or backs is not None else False) if color is None else color
    if not mode or (colors is None and backs is None):
        return grid_to_text(grid)
    cols = grid.columns
    rows = []
    for r, line in enumerate(grid.lines):
        ascii_only = bool(_PLAIN_ASCII.match(line))
        cells = None if ascii_only else graphemes(line)
        length = len(line) if ascii_only else len(cells)
        wide_step = (not ascii_only) and length < cols
        out, opened, col = '', '', 0
        row_off = r * cols
        for c in range(length):
            ch = line[c] if ascii_only else cells[c]
            cell_col = col if wide_step else c
            col += max(1, grapheme_width(ch)) if wide_step else 1
            if backs is None and ch == ' ':
                out += ch
                continue
            clamped_col = cell_col if cell_col < cols else cols - 1
            cell_idx = row_off + clamped_col
            at = cell_idx * 3
            cover = alpha[cell_idx] if alpha is not None else 255
            if cover == 0:
                code = '0'
            elif cover < 255:
                code = f"49;{_ansi(mode, colors, at, 38) if colors is not None else '39'}"
            elif colors is not None and backs is not None:
                code = f"{_ansi(mode, colors, at, 38)};{_ansi(mode, backs, at, 48)}"
            elif colors is not None:
                code = _ansi(mode, colors, at, 38)
            else:
                code = _ansi(mode, backs, at, 48)
            if code != opened and not (code == '0' and opened == ''):
                out += f'\x1b[{code}m'
                opened = code
            out += ch
        rows.append(f'{out}\x1b[0m' if opened and opened != '0' else out)
    return '\n'.join(rows)


_XML = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}
_XML_RE = re.compile('[&<>"\']')


def escape_xml(text):
    return _XML_RE.sub(lambda m: _XML[m.group(0)], text)


_HEX2 = tuple(f'{i:02x}' for i in range(256))


def _hex(colors, at):
    return f'#{_HEX2[colors[at]]}{_HEX2[colors[at + 1]]}{_HEX2[colors[at + 2]]}'


FONT = "'JetBrains Mono', 'Fira Code', ui-monospace, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', 'Hiragino Sans', 'Noto Sans CJK JP', monospace"
NO_COLOR = ''


def _blocks():
    blocks = {}

    def add(ch, rects, alpha=None):
        blocks[ch] = (rects, alpha)

    add('█', [(0, 8, 0, 24)])
    add('▀', [(0, 8, 0, 12)])
    add('▄', [(0, 8, 12, 24)])
    add('▌', [(0, 4, 0, 24)])
    add('▐', [(4, 8, 0, 24)])
    for k in range(1, 8):
        add(chr(0x2580 + k), [(0, 8, 24 - 3 * k, 24)])
    for k in range(1, 8):
        add(chr(0x2590 - k), [(0, k, 0, 24)])
    add('▔', [(0, 8, 0, 3)])
    add('▕', [(7, 8, 0, 24)])
    add('░', [(0, 8, 0, 24)], 0.25)
    add('▒', [(0, 8, 0, 24)], 0.5)
    add('▓', [(0, 8, 0, 24)], 0.75)
    quad = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'
    quarter = [(0, 4, 0, 12), (4, 8, 0, 12), (0, 4, 12, 24), (4, 8, 12, 24)]
    for bits in range(1, 16):
        if quad[bits] not in blocks:
            add(quad[bits], [rect for i, rect in enumerate(quarter) if bits & (1 << i)])
    sixth = [(0, 4, 0, 8), (4, 8, 0, 8), (0, 4, 8, 16), (4, 8, 8, 16), (0, 4, 16, 24), (4, 8, 16, 24)]
    code = 0x1fb00
    for bits in range(1, 63):
        if bits not in (21, 42):
            add(chr(code), [rect for i, rect in enumerate(sixth) if bits & (1 << i)])
            code += 1
    # Unicode 16.0 Block Octants (2×4 solid blocks: U+1CD00..U+1CDE5 plus legacy quarter/eighth patterns).
    eighth = [
        (0, 4, 0, 6), (4, 8, 0, 6),
        (0, 4, 6, 12), (4, 8, 6, 12),
        (0, 4, 12, 18), (4, 8, 12, 18),
        (0, 4, 18, 24), (4, 8, 18, 24),
    ]
    for bits in range(1, 255):
        ch = OCTANT_MAP[bits]
        if ch not in blocks:
            add(ch, [rect for i, rect in enumerate(eighth) if bits & (1 << i)])
    return blocks


BLOCKS = _blocks()


def block_shape(ch):
    """A block element, shade, sextant or octant as rectangles in an 8 × 24 cell, with a coverage for shades; None otherwise."""
    return BLOCKS.get(ch)


# 128-entry packed box-drawing table for U+2500..U+257F: 2 bits per arm [N, E, S, W] (0=none, 1=light, 2=heavy, 3=double).
_BOX_ARMS = (
    68, 136, 17, 34, 0, 0, 0, 0, 0, 0, 0, 0, 20, 24, 36, 40, 80, 144, 96, 160, 5, 9, 6, 10, 65, 129, 66, 130, 21, 25, 22, 37,
    38, 26, 41, 42, 81, 145, 82, 97, 98, 146, 161, 162, 84, 148, 88, 152, 100, 164, 104, 168, 69, 133, 73, 137, 70, 134, 74, 138, 85, 149, 89, 153,
    86, 101, 102, 150, 90, 165, 105, 154, 169, 166, 106, 170, 0, 0, 0, 0, 204, 51, 28, 52, 60, 208, 112, 240, 13, 7, 15, 193, 67, 195, 29, 55,
    63, 209, 115, 243, 220, 116, 252, 205, 71, 207, 221, 119, 255, 0, 0, 0, 0, 0, 0, 0, 64, 1, 4, 16, 128, 2, 8, 32, 72, 33, 132, 18,
)
_BOX_SHAPES = {}


def box_drawing_shape(ch):
    """Returns normalized [0..1] vector strokes {'lines': [...], 'arcs': [...]} for U+2500..U+257F, or None otherwise."""
    if not ch:
        return None
    code = ord(ch[0])
    if code < 0x2500 or code > 0x257f:
        return None
    cached = _BOX_SHAPES.get(code)
    if cached is not None:
        return cached
    lines = []
    arcs = []
    packed = _BOX_ARMS[code - 0x2500]
    d = 0.14
    if packed > 0:
        n_arm, e_arm, s_arm, w_arm = packed & 3, (packed >> 2) & 3, (packed >> 4) & 3, (packed >> 6) & 3
        has_dbl_h = e_arm == 3 or w_arm == 3
        has_dbl_v = n_arm == 3 or s_arm == 3
        if n_arm in (1, 2):
            lines.append((0.5, 0, 0.5, 0.5 + d if (has_dbl_h and not s_arm) else 0.5, n_arm == 2))
        if s_arm in (1, 2):
            lines.append((0.5, 0.5 - d if (has_dbl_h and not n_arm) else 0.5, 0.5, 1, s_arm == 2))
        if w_arm in (1, 2):
            lines.append((0, 0.5, 0.5 + d if (has_dbl_v and not e_arm) else 0.5, 0.5, w_arm == 2))
        if e_arm in (1, 2):
            lines.append((0.5 - d if (has_dbl_v and not w_arm) else 0.5, 0.5, 1, 0.5, e_arm == 2))
        if n_arm == 3:
            lines.append((0.5 - d, 0, 0.5 - d, 0.5 - d if w_arm == 3 else 0.5 if w_arm > 0 else 0.5 if s_arm == 3 else 0.5 + d if e_arm == 3 else 0.5, False))
            lines.append((0.5 + d, 0, 0.5 + d, 0.5 - d if e_arm == 3 else 0.5 if e_arm > 0 else 0.5 if s_arm == 3 else 0.5 + d if w_arm == 3 else 0.5, False))
        if s_arm == 3:
            lines.append((0.5 - d, 0.5 + d if w_arm == 3 else 0.5 if w_arm > 0 else 0.5 if n_arm == 3 else 0.5 - d if e_arm == 3 else 0.5, 0.5 - d, 1, False))
            lines.append((0.5 + d, 0.5 + d if e_arm == 3 else 0.5 if e_arm > 0 else 0.5 if n_arm == 3 else 0.5 - d if w_arm == 3 else 0.5, 0.5 + d, 1, False))
        if w_arm == 3:
            lines.append((0, 0.5 - d, 0.5 - d if n_arm == 3 else 0.5 if n_arm > 0 else 0.5 if e_arm == 3 else 0.5 + d if s_arm == 3 else 0.5, 0.5 - d, False))
            lines.append((0, 0.5 + d, 0.5 - d if s_arm == 3 else 0.5 if s_arm > 0 else 0.5 if e_arm == 3 else 0.5 + d if n_arm == 3 else 0.5, 0.5 + d, False))
        if e_arm == 3:
            lines.append((0.5 + d if n_arm == 3 else 0.5 if n_arm > 0 else 0.5 if w_arm == 3 else 0.5 - d if s_arm == 3 else 0.5, 0.5 - d, 1, 0.5 - d, False))
            lines.append((0.5 + d if s_arm == 3 else 0.5 if s_arm > 0 else 0.5 if w_arm == 3 else 0.5 - d if n_arm == 3 else 0.5, 0.5 + d, 1, 0.5 + d, False))
    elif 0x2504 <= code <= 0x250b:
        heavy = (code & 1) == 1
        vert = (code & 2) != 0
        dashes = 4 if code >= 0x2508 else 3
        step = 1 / dashes
        for k in range(dashes):
            a, b = k * step + step * 0.14, (k + 1) * step - step * 0.14
            lines.append((0.5, a, 0.5, b, heavy) if vert else (a, 0.5, b, 0.5, heavy))
    elif 0x254c <= code <= 0x254f:
        heavy = (code & 1) == 1
        vert = code >= 0x254e
        for k in range(2):
            a, b = k * 0.5 + 0.08, (k + 1) * 0.5 - 0.08
            lines.append((0.5, a, 0.5, b, heavy) if vert else (a, 0.5, b, 0.5, heavy))
    elif code == 0x256d:
        arcs.append((1, 0.5, 0.5, 0.5, 0.5, 1))
    elif code == 0x256e:
        arcs.append((0, 0.5, 0.5, 0.5, 0.5, 1))
    elif code == 0x256f:
        arcs.append((0, 0.5, 0.5, 0.5, 0.5, 0))
    elif code == 0x2570:
        arcs.append((1, 0.5, 0.5, 0.5, 0.5, 0))
    elif code == 0x2571:
        lines.append((1, 0, 0, 1, False))
    elif code == 0x2572:
        lines.append((0, 0, 1, 1, False))
    elif code == 0x2573:
        lines.extend([(1, 0, 0, 1, False), (0, 0, 1, 1, False)])
    shape = {'lines': lines, 'arcs': arcs}
    _BOX_SHAPES[code] = shape
    return shape


def _is_braille(ch):
    if not ch:
        return False
    c = ord(ch[0])
    return 0x2800 <= c <= 0x28ff


def _is_vector_shape(ch):
    return ch in BLOCKS or _is_braille(ch) or (box_drawing_shape(ch) is not None)


_BRAILLE_DOTS = (
    (0x01, 0, 0), (0x02, 0, 1), (0x04, 0, 2), (0x40, 0, 3),
    (0x08, 1, 0), (0x10, 1, 1), (0x20, 1, 2), (0x80, 1, 3),
)


def _runs(grid, r, use_color, skip=None):
    """Runs of cells that share colours, so markup stays a few spans per row rather than one per character."""
    line = grid.lines[r]
    ascii_only = bool(_PLAIN_ASCII.match(line))
    cells = None if ascii_only else graphemes(line)
    length = len(line) if ascii_only else len(cells)
    wide_step = (not ascii_only) and length < grid.columns
    out = []
    colors = grid.colors if use_color else None
    backs = getattr(grid, 'backgrounds', None) if use_color else None
    alpha = getattr(grid, 'alpha', None)
    row_off = r * grid.columns
    col = 0
    for c in range(length):
        ch = line[c] if ascii_only else cells[c]
        cell_col = col if wide_step else c
        col += max(1, grapheme_width(ch)) if wide_step else 1
        if skip is not None and skip(ch):
            ch = ' '
        clamped_col = cell_col if cell_col < grid.columns else grid.columns - 1
        cell_idx = row_off + clamped_col
        at = cell_idx * 3
        clear = alpha[cell_idx] < 255 if alpha is not None else False
        color = _hex(colors, at) if colors is not None and ch != ' ' else NO_COLOR
        back = _hex(backs, at) if backs is not None and not clear else NO_COLOR
        last = out[-1] if out else None
        if last and last['back'] == back and (last['color'] == color or ch == ' '):
            last['text'] += ch
        elif last and last['back'] == back and trim(last['text']) == '':
            last['text'] += ch
            last['color'] = color
        else:
            out.append({'text': ch, 'color': color, 'back': back})
    return out


def _cell_of(grid, font_size, line_height):
    size = 12 if font_size is None else font_size
    lead = size * (1 if line_height is None else line_height)
    aspect = getattr(grid, 'cell_aspect', None)
    return size, lead, lead / aspect if aspect and aspect > 0 else size * 0.6


def _svg_body(grid, o, width):
    """The SVG body of one grid: backgrounds, vectorized block/octant/braille/box shapes, and text, in px."""
    _, lead, advance = _cell_of(grid, o['font_size'], o['line_height'])
    backgrounds = getattr(grid, 'backgrounds', None)
    use_color = o['color'] is not False and (grid.colors is not None or backgrounds is not None)
    shapes = o['blocks'] != 'text'
    out = ''
    backs = backgrounds if use_color else None
    alpha = getattr(grid, 'alpha', None)
    if backs is not None:
        paths = {}

        def back_at(r, c):
            return '' if alpha is not None and alpha[r * grid.columns + c] < 255 else _hex(backs, (r * grid.columns + c) * 3)

        for r in range(grid.rows):
            start = 0
            for c in range(1, grid.columns + 1):
                if c < grid.columns and back_at(r, c) == back_at(r, start):
                    continue
                color = back_at(r, start)
                if color:
                    paths[color] = paths.get(color, '') + (
                        f'M{to_fixed(start * advance, 2)} {to_fixed(r * lead, 2)}h{to_fixed((c - start) * advance, 2)}'
                        f'v{to_fixed(lead, 2)}h{to_fixed(-(c - start) * advance, 2)}z')
                start = c
        for color, d in paths.items():
            out += f'<path fill="{color}" d="{d}"/>'
    if shapes:
        colors = grid.colors if use_color else None
        paths = {}
        sx, sy = advance / 8, lead / 24
        for r in range(grid.rows):
            cells = cells_of(grid.lines[r])
            if not any(ch in BLOCKS for ch in cells):
                continue
            opened = {}

            def close(rect, y1):
                d = (f"M{to_fixed(rect['x0'] * sx, 2)} {to_fixed(r * lead + rect['y0'] * sy, 2)}h{to_fixed((rect['x1'] - rect['x0']) * sx, 2)}"
                     f"v{to_fixed((y1 - rect['y0']) * sy, 2)}h{to_fixed(-(rect['x1'] - rect['x0']) * sx, 2)}z")
                paths[rect['key']] = paths.get(rect['key'], '') + d

            for y in range(25):
                nxt = {}
                if y < 24:
                    run = None

                    def flush():
                        nonlocal run
                        if not run:
                            return
                        key = f"{run['x0']},{run['x1']},{run['key']}"
                        known = opened.get(key)
                        if known:
                            nxt[key] = known
                            del opened[key]
                        else:
                            nxt[key] = {**run, 'y0': y}
                        run = None

                    for c, ch in enumerate(cells):
                        block = BLOCKS.get(ch)
                        if not block:
                            flush()
                            continue
                        rects, shade = block
                        color = _hex(colors, (r * grid.columns + c) * 3) if colors is not None else NO_COLOR
                        key = f"{color}|{number(1 if shade is None else shade)}"
                        covered = False
                        for x0, x1, y0, y1 in rects:
                            if y < y0 or y >= y1:
                                continue
                            covered = True
                            a, b = c * 8 + x0, c * 8 + x1
                            if run and run['key'] == key and run['x1'] == a:
                                run['x1'] = b
                            else:
                                flush()
                                run = {'x0': a, 'x1': b, 'key': key}
                        if not covered:
                            flush()
                    flush()
                for rect in opened.values():
                    close(rect, y)
                opened = nxt
        for key, d in paths.items():
            color, shade = key.split('|')
            out += '<path' + (f' fill="{color}"' if color else '') + (f' fill-opacity="{shade}"' if shade != '1' else '') + f' d="{d}"/>'

        # Braille dots (U+2801..U+28FF) and Box-drawing strokes (U+2500..U+257F)
        dot_paths = {}
        dot_r = max(0.45, min(advance / 4, lead / 8) * 0.72)
        r_str, d_str = to_fixed(dot_r, 2), to_fixed(dot_r * 2, 2)
        stroke_paths = {}
        light_stroke = max(0.7, min(advance, lead) * 0.13)
        heavy_stroke = light_stroke * 1.9
        lw_str, hw_str = to_fixed(light_stroke, 2), to_fixed(heavy_stroke, 2)
        for r in range(grid.rows):
            cells = cells_of(grid.lines[r])
            wide_step = len(cells) < grid.columns
            col = 0
            for c, ch in enumerate(cells):
                cell_col = col if wide_step else c
                col += max(1, grapheme_width(ch)) if wide_step else 1
                code = ord(ch[0]) if ch else 0
                if 0x2801 <= code <= 0x28ff:
                    bits = code - 0x2800
                    color = _hex(colors, (r * grid.columns + min(cell_col, grid.columns - 1)) * 3) if colors is not None else NO_COLOR
                    d = dot_paths.get(color, '')
                    x0, y0 = cell_col * advance, r * lead
                    for bit, dx, dy in _BRAILLE_DOTS:
                        if not (bits & bit):
                            continue
                        cx = x0 + ((dx + 0.5) / 2) * advance
                        cy = y0 + ((dy + 0.5) / 4) * lead
                        d += f'M{to_fixed(cx - dot_r, 2)} {to_fixed(cy, 2)}a{r_str} {r_str} 0 1 0 {d_str} 0a{r_str} {r_str} 0 1 0 -{d_str} 0'
                    dot_paths[color] = d
                elif 0x2500 <= code <= 0x257f:
                    shape = box_drawing_shape(ch)
                    if not shape:
                        continue
                    color = _hex(colors, (r * grid.columns + min(cell_col, grid.columns - 1)) * 3) if colors is not None else NO_COLOR
                    x0, y0 = cell_col * advance, r * lead
                    for ax, ay, bx, by, heavy in shape['lines']:
                        key = f"{color}|{hw_str if heavy else lw_str}"
                        seg = f'M{to_fixed(x0 + ax * advance, 2)} {to_fixed(y0 + ay * lead, 2)}L{to_fixed(x0 + bx * advance, 2)} {to_fixed(y0 + by * lead, 2)}'
                        stroke_paths[key] = stroke_paths.get(key, '') + seg
                    for ax, ay, cx, cy, bx, by in shape['arcs']:
                        key = f'{color}|{lw_str}'
                        seg = (f'M{to_fixed(x0 + ax * advance, 2)} {to_fixed(y0 + ay * lead, 2)}'
                               f'Q{to_fixed(x0 + cx * advance, 2)} {to_fixed(y0 + cy * lead, 2)} {to_fixed(x0 + bx * advance, 2)} {to_fixed(y0 + by * lead, 2)}')
                        stroke_paths[key] = stroke_paths.get(key, '') + seg
        for color, d in dot_paths.items():
            out += '<path' + (f' fill="{color}"' if color else '') + f' d="{d}"/>'
        for key, d in stroke_paths.items():
            color, sw = key.split('|')
            out += f'<path fill="none" stroke="{color or "currentColor"}" stroke-width="{sw}" stroke-linecap="square" d="{d}"/>'

    text_uses = use_color and grid.colors is not None
    for r in range(grid.rows):
        parts = _runs(grid, r, text_uses, _is_vector_shape if shapes else None)
        if all(trim(run['text']) == '' for run in parts):
            continue
        spans = ''.join(
            f"<tspan fill=\"{run['color']}\">{escape_xml(run['text']).replace(' ', chr(0xa0))}</tspan>" if run['color']
            else escape_xml(run['text']).replace(' ', chr(0xa0)) for run in parts)
        out += f'<text x="0" y="{to_fixed((r + 0.8) * lead, 2)}" textLength="{number(width)}" lengthAdjust="spacing">{spans}</text>'
    return out


def _svg_frame(grid, o):
    size, lead, advance = _cell_of(grid, o['font_size'], o['line_height'])
    return size, math.ceil(advance * grid.columns), math.ceil(lead * grid.rows)


def _svg_open(grid, o, width, height, size, style=''):
    ink = o['ink'] if o['ink'] is not None else '#111' if grid.background == 'light' else '#eee'
    dark = o['dark']
    dark_ink, dark_back = (dark.get('ink'), dark.get('background')) if dark is not None else (None, None)
    css = ((f"@media (prefers-color-scheme: dark){{{f'.i{{fill:{dark_ink}}}' if dark_ink else ''}{f'.b{{fill:{dark_back}}}' if dark_back else ''}}}"
            if dark is not None else '') + style)
    label = f"<title>{escape_xml(o['title'])}</title>" if o['title'] else ''
    background = o['background']
    fill = f'<rect class="b" width="100%" height="100%" fill="{escape_xml(background if background is not None else "none")}"/>' if background or dark_back else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{number(width)}" height="{number(height)}" viewBox="0 0 {number(width)} {number(height)}" '
            + ('role="img"' if o['title'] else 'aria-hidden="true"') + '>'
            + label + (f"<style>{css.replace('<', '')}</style>" if css else '') + fill
            + f'<g class="i" font-family="{escape_xml(o["font_family"] if o["font_family"] is not None else FONT)}" font-size="{number(size)}" '
            + f'fill="{escape_xml(ink)}" xml:space="preserve" style="white-space:pre">')


def _markup(font_family=None, font_size=None, line_height=None, ink=None, background=None, color=True, dark=None, blocks=None, title=None):
    return {'font_family': font_family, 'font_size': font_size, 'line_height': line_height, 'ink': ink, 'background': background,
            'color': color, 'dark': dark, 'blocks': blocks, 'title': title}


def grid_to_svg(grid, font_family: Optional[str] = None, font_size: Optional[float] = None, line_height: Optional[float] = None,
                ink: Optional[str] = None, background: Optional[str] = None, color: bool = True, dark: Optional[dict] = None,
                blocks: Optional[str] = None, title: Optional[str] = None) -> str:
    """The grid as a standalone SVG, sized in px: text rows laid out with `textLength`, and block elements, octants,
    braille dots and box-drawing lines drawn as exact vector paths (`blocks='shapes'`, default; `'text'` keeps characters)."""
    o = _markup(font_family, font_size, line_height, ink, background, color, dark, blocks, title)
    size, width, height = _svg_frame(grid, o)
    return f'{_svg_open(grid, o, width, height, size)}{_svg_body(grid, o, width)}</g></svg>'


def grids_to_animated_svg(grids: Sequence, fps: Optional[float] = None, delays: Optional[Sequence[float]] = None, loop: bool = True, **markup) -> str:
    """Grids as one animated SVG driven by CSS keyframes alone (no script). Under prefers-reduced-motion holds frame 0."""
    if not grids:
        raise ValueError('grids_to_animated_svg needs at least one grid.')
    o = _markup(**markup)
    fps = fps if fps and fps > 0 else 12
    loop = loop is not False
    n = len(grids)
    frames = [_svg_frame(grid, o) for grid in grids]
    width, height = max(f[1] for f in frames), max(f[2] for f in frames)

    def duration(i):
        d = delays[i] if delays is not None and i < len(delays) else None
        return max(10, d) if d is not None and d > 0 else 1000 / fps

    durations = [duration(i) for i in range(n)]
    total = sum(durations)

    def seconds(ms):
        return f'{to_fixed(ms / 1000, 4)}s'

    rules = {}
    for d in durations:
        if d not in rules:
            rules[d] = f's{len(rules)}'
    style = '' if n == 1 else (
        f".f{{visibility:hidden;animation-duration:{seconds(total)};animation-iteration-count:{'infinite' if loop else '1'}}}"
        + ''.join(f'@keyframes {name}{{0%{{visibility:visible}}{to_fixed((d / total) * 100, 4)}%{{visibility:hidden}}100%{{visibility:hidden}}}}' for d, name in rules.items())
        + ('' if loop else '.l{animation:h 1s 1 forwards}@keyframes h{0%,100%{visibility:visible}}')
        + '@media (prefers-reduced-motion: reduce){.f{animation:none}.f0{visibility:visible}}')
    start = 0
    body = ''
    for i, grid in enumerate(grids):
        last = not loop and i == n - 1
        css = f"{'' if last else f'animation-name:{rules[durations[i]]};'}animation-delay:{seconds(start)}"
        start += durations[i]
        cls = '' if n == 1 else f" class=\"f f{i}{' l' if last else ''}\" style=\"{css}\""
        body += f'<g{cls}>{_svg_body(grid, o, frames[i][1])}</g>'
    return f'{_svg_open(grids[0], o, width, height, frames[0][0], style)}{body}</g></svg>'


def grid_to_html(grid, font_family: Optional[str] = None, font_size: Optional[float] = None, line_height: Optional[float] = None,
                 ink: Optional[str] = None, background: Optional[str] = None, color: bool = True) -> str:
    """The grid as a <pre>, coloured with spans when the grid has colours."""
    size = 12 if font_size is None else font_size
    ink = ink if ink is not None else '#111' if grid.background == 'light' else '#eee'
    use_color = color is not False and (grid.colors is not None or getattr(grid, 'backgrounds', None) is not None)
    style = ';'.join([f'font-family:{font_family if font_family is not None else FONT}', f'font-size:{number(size)}px',
                      f'line-height:{number(1 if line_height is None else line_height)}', f'color:{ink}', 'margin:0', 'white-space:pre',
                      *([f'background:{background}'] if background else [])])

    def span(run):
        css = (f"color:{run['color']};" if run['color'] else '') + (f"background:{run['back']}" if run['back'] else '')
        return f'<span style="{re.sub(";$", "", css)}">{escape_xml(run["text"])}</span>' if css else escape_xml(run['text'])

    body = '\n'.join(''.join(span(run) for run in _runs(grid, r, use_color)) for r in range(len(grid.lines)))
    return f'<pre style="{escape_xml(style)}">{body}</pre>'


__all__ = ('block_shape', 'box_drawing_shape', 'grid_to_ansi', 'grid_to_html', 'grid_to_svg', 'grid_to_text', 'grids_to_animated_svg', 'nearest_ansi256')
