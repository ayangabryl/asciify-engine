# Port of engine/src/diagram/draw.ts
import builtins
import math
import re

from .._js import js_round, string, trim, trim_end
from .width import pad_to, text_width, wrap

# The line set a box or table is drawn in. `markdown` (tables only) writes a GitHub table; `none` draws no lines.
BORDERS = {
    'single': dict(tl='┌', tr='┐', bl='└', br='┘', h='─', v='│', td='┬', tu='┴', tr_='├', tl_='┤', x='┼'),
    'rounded': dict(tl='╭', tr='╮', bl='╰', br='╯', h='─', v='│', td='┬', tu='┴', tr_='├', tl_='┤', x='┼'),
    'double': dict(tl='╔', tr='╗', bl='╚', br='╝', h='═', v='║', td='╦', tu='╩', tr_='╠', tl_='╣', x='╬'),
    'heavy': dict(tl='┏', tr='┓', bl='┗', br='┛', h='━', v='┃', td='┳', tu='┻', tr_='┣', tl_='┫', x='╋'),
    'ascii': dict(tl='+', tr='+', bl='+', br='+', h='-', v='|', td='+', tu='+', tr_='+', tl_='+', x='+'),
}


def _lines_of(border):
    if border not in BORDERS:
        raise ValueError(f'unknown border {border!r}')
    return BORDERS[border]


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def box(content, border='rounded', padding=None, title=None, title_align='left', align='left', width=None):
    """Text in a box whose edges line up whatever it holds: CJK, emoji and accents are measured by the columns they take.
    `padding` is spaces inside the border, one number for both or (vertical, horizontal); default (0, 1). `width` is the
    columns inside the border (text is wrapped to it); default the widest line."""
    border = border or 'rounded'
    py, px = (padding, padding) if _is_number(padding) else (padding if padding is not None else (0, 1))
    raw = ('\n'.join('' if v is None else string(v) for v in content) if isinstance(content, (list, tuple)) else string(content)).replace('\t', '  ')
    title_text = f' {title} ' if title else ''
    lines = wrap(raw, max(1, width)) if width else raw.split('\n')
    inner = max(width or 0, *map(text_width, lines), text_width(title_text) - px * 2 + (0 if border == 'none' else 2))
    lines = [''] * py + lines + [''] * py
    span = inner + px * 2
    body = [' ' * px + pad_to(line, inner, align) + ' ' * px for line in lines]
    if border == 'none':
        return '\n'.join(line for i, line in enumerate([trim(title_text), *body]) if i > 0 or line)
    b = _lines_of(border)
    top = b['h'] * span
    if title_text:
        room = span - text_width(title_text)
        at = room - 1 if title_align == 'right' else room >> 1 if title_align == 'center' else 1
        start = max(0, min(room, at))
        top = b['h'] * start + title_text + b['h'] * max(0, room - start)
    return '\n'.join([b['tl'] + top + b['tr'], *(b['v'] + line + b['v'] for line in body), b['bl'] + b['h'] * span + b['br']])


_NUMERIC = re.compile(r'[-+]?[0-9,]*\.?[0-9]+%?')


def _numeric(value):
    return _is_number(value) or (isinstance(value, str) and _NUMERIC.fullmatch(trim(value)) is not None)


def table(rows, header=True, border='single', align=None, padding=1, rules=False, max_column_width=None):
    """Rows as a table whose columns line up whatever they hold: wide and combining characters measured by columns.
    `border` is a BORDERS style, 'none' or 'markdown' (a GitHub table). `align` is one alignment for every column or one a
    column; default numbers right, the rest left. `rules` draws rules between body rows; a column wider than
    `max_column_width` wraps."""
    header = True if header is None else header
    border = border or 'single'
    pad = max(0, 1 if padding is None else padding)
    rows = [list(row) for row in rows]
    count = max([0, *(len(row) for row in rows)])
    if not count:
        return ''
    cells = [[('' if c >= len(row) or row[c] is None else string(row[c])).replace('\t', '  ') for c in range(count)] for row in rows]

    def align_of(c):
        if isinstance(align, str):
            return align
        if align is not None and c < len(align) and align[c]:
            return align[c]
        body = [row[c] for row in rows[1 if header else 0:] if c < len(row) and row[c] is not None and not (isinstance(row[c], str) and row[c] == '')]
        return 'right' if body and all(map(_numeric, body)) else 'left'

    aligns = [align_of(c) for c in range(count)]
    cap = max_column_width if max_column_width and max_column_width > 0 else math.inf
    # Each cell as its lines, wrapped where a column is capped.
    split = [[wrap(cell, cap) if cap < math.inf else cell.split('\n') for cell in row] for row in cells]
    widths = [max(3 if border == 'markdown' else 1, *(max([0, *map(text_width, row[c])]) for row in split)) for c in range(count)]
    space = ' ' * pad

    def row_lines(row, sep, edge):
        height = max([1, *(len(lines) for lines in row)])
        return [edge[0] + sep.join(space + pad_to(lines[k] if k < len(lines) else '', widths[c], aligns[c]) + space for c, lines in enumerate(row)) + edge[1]
                for k in range(height)]

    if border == 'markdown':
        def esc(row):
            return [['<br>'.join(lines).replace('|', '\\|')] for lines in row]

        def dashes_of(c, w):
            dashes = '-' * (w + pad * 2 - (2 if aligns[c] == 'center' else 1 if aligns[c] == 'right' else 0))
            return f':{dashes}:' if aligns[c] == 'center' else f'{dashes}:' if aligns[c] == 'right' else dashes

        rule = '|' + '|'.join(dashes_of(c, w) for c, w in enumerate(widths)) + '|'
        lines = [row_lines(esc(row), '|', ('|', '|'))[0] for row in split]
        if header:
            return '\n'.join([lines[0], rule, *lines[1:]])
        return '\n'.join(['|' + '|'.join(' ' * (w + pad * 2) for w in widths) + '|', rule, *lines])
    if border == 'none':
        out = []
        for r, row in enumerate(split):
            out.extend(trim_end(line) for line in row_lines(row, '  ', ('', '')))
            if header and r == 0:
                out.append(trim_end('  '.join('─' * (w + pad * 2) for w in widths)))
        return '\n'.join(out)
    b = _lines_of(border)

    def rule(left, middle, right):
        return left + middle.join(b['h'] * (w + pad * 2) for w in widths) + right

    out = [rule(b['tl'], b['td'], b['tr'])]
    for r, row in enumerate(split):
        out.extend(row_lines(row, b['v'], (b['v'], b['v'])))
        if r < len(split) - 1 and ((header and r == 0) or rules):
            out.append(rule(b['tr_'], b['x'], b['tl_']))
    out.append(rule(b['bl'], b['tu'], b['br']))
    return '\n'.join(out)


def _from_paths(paths):
    root = {'name': '', 'children': []}
    for path in paths:
        at = root
        for part in filter(None, path.split('/')):
            nxt = next((child for child in at['children'] if child['name'] == part), None)
            if nxt is None:
                nxt = {'name': part, 'children': []}
                at['children'].append(nxt)
            at = nxt
    return root['children']


def _index_key(key):
    # Object.entries lists keys that are array indices first, in numeric order, then the rest in insertion order.
    if re.fullmatch(r'0|[1-9][0-9]*', key) and int(key) < 2 ** 32 - 1:
        return int(key)
    return None


def _to_nodes(value):
    if isinstance(value, str):
        return [{'name': value, 'children': []}]
    if isinstance(value, (list, tuple)):
        if all(isinstance(item, str) for item in value):
            return _from_paths(value)
        return [node for item in value for node in _to_nodes(item)]
    if not isinstance(value, dict):
        return []
    if isinstance(value.get('name'), str) and ('children' not in value or isinstance(value['children'], (list, tuple))):
        return [{'name': value['name'], 'children': [node for child in value.get('children') or [] for node in _to_nodes(child)]}]
    items = [(key if isinstance(key, str) else string(key), child) for key, child in value.items()]
    indexed = sorted((item for item in items if _index_key(item[0]) is not None), key=lambda item: _index_key(item[0]))
    items = indexed + [item for item in items if _index_key(item[0]) is None]
    return [{
        'name': name,
        'children': _to_nodes(child) if isinstance(child, (dict, list, tuple)) else [] if child is None or child is True else [{'name': string(child), 'children': []}],
    } for name, child in items]


def tree(value, style='unicode'):
    """A tree: {'name', 'children'}, a nested dict ({'src': {'a.ts': None}}), or a list of paths (['src/a.ts', 'src/b/c.ts']).
    `style` 'unicode' (├── └──) or 'ascii' (|-- `--)."""
    branch, last, pipe, gap = ('|-- ', '`-- ', '|   ', '    ') if style == 'ascii' else ('├── ', '└── ', '│   ', '    ')
    out = []

    def walk(nodes, prefix):
        for i, node in enumerate(nodes):
            end = i == len(nodes) - 1
            out.append(prefix + (last if end else branch) + node['name'])
            walk(node['children'], prefix + (gap if end else pipe))

    nodes = _to_nodes(value)
    # One root is written plainly, its children under it.
    if len(nodes) == 1:
        out.append(nodes[0]['name'])
        walk(nodes[0]['children'], '')
    else:
        walk(nodes, '')
    return '\n'.join(out)


_SPARK_BLOCKS = '▁▂▃▄▅▆▇█'
_FRACTIONAL_BLOCKS = ('', '▏', '▎', '▍', '▌', '▋', '▊', '▉')
_BRAILLE_BITS = (
    (0x01, 0x08),
    (0x02, 0x10),
    (0x04, 0x20),
    (0x40, 0x80),
)
_DEFAULT_SERIES_PALETTE = (
    (88, 196, 255),
    (255, 138, 91),
    (129, 230, 152),
    (214, 158, 255),
    (255, 214, 102),
)
_CHART_HEX_RE = re.compile(r'^#([0-9a-f]{3}|[0-9a-f]{6})$', re.IGNORECASE)
_CHART_RGB_RE = re.compile(r'^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)', re.IGNORECASE)


def _parse_chart_rgb(color):
    if not color:
        return None
    if isinstance(color, (list, tuple)) and len(color) >= 3 and _is_number(color[0]):
        return (
            max(0, min(255, int(round(float(color[0]))))),
            max(0, min(255, int(round(float(color[1]))))),
            max(0, min(255, int(round(float(color[2]))))),
        )
    if not isinstance(color, str):
        return None
    s = color.strip()
    m = _CHART_HEX_RE.match(s)
    if m:
        h = m.group(1)
        if len(h) == 3:
            h = h[0] * 2 + h[1] * 2 + h[2] * 2
        n = int(h, 16)
        return ((n >> 16) & 255, (n >> 8) & 255, n & 255)
    m = _CHART_RGB_RE.match(s)
    if m:
        return (
            max(0, min(255, int(m.group(1)))),
            max(0, min(255, int(m.group(2)))),
            max(0, min(255, int(m.group(3)))),
        )
    return None


def _ansi_fg(rgb, text):
    return f'\x1b[38;2;{rgb[0]};{rgb[1]};{rgb[2]}m{text}\x1b[0m'


def _fmt_chart_num(value):
    if value is None:
        return ''
    v = float(value)
    if not math.isfinite(v):
        return '0'
    av = abs(v)
    if av >= 1e9:
        s = f'{v / 1e9:.1f}'.rstrip('0').rstrip('.')
        return f'{s}B'
    if av >= 1e6:
        s = f'{v / 1e6:.1f}'.rstrip('0').rstrip('.')
        return f'{s}M'
    if av >= 1e4:
        s = f'{v / 1e3:.1f}'.rstrip('0').rstrip('.')
        return f'{s}k'
    if v == int(v):
        return str(int(v))
    if av >= 100:
        return f'{v:.0f}'
    if av >= 10:
        text = f'{v:.1f}'.rstrip('0').rstrip('.')
    else:
        text = f'{v:.2f}'.rstrip('0').rstrip('.')
    return '0' if text == '-0' else text


def _resample_series(values, target_len):
    n = len(values)
    if target_len <= 0 or n == 0:
        return []
    if n == target_len:
        return list(values)
    if n == 1:
        return [values[0]] * target_len
    out = []
    for i in range(target_len):
        pos = 0.0 if target_len == 1 else (i * (n - 1)) / (target_len - 1)
        lo = int(math.floor(pos))
        hi = min(n - 1, lo + 1)
        va, vb = values[lo], values[hi]
        a_ok = _is_number(va) and math.isfinite(va)
        b_ok = _is_number(vb) and math.isfinite(vb)
        if a_ok and b_ok:
            f = pos - lo
            out.append(float(va) * (1.0 - f) + float(vb) * f)
        elif a_ok:
            out.append(float(va))
        elif b_ok:
            out.append(float(vb))
        else:
            out.append(None)
    return out


def sparkline(values, *, min_value=None, max_value=None, min=None, max=None, width=None, bars=None, color=None):
    """Single-line Unicode block sparkline (`▁▂▃▄▅▆▇█`) from a sequence of numbers.
    Matches `sparkline()` in JS `diagram/charts.ts`: supports `min`/`max` (or `min_value`/`max_value`),
    `width` resampling, custom `bars`, and flat or 2-stop gradient ANSI truecolor (`color`)."""
    from .width import graphemes as _graphemes

    seq = list(values) if values is not None else []
    if not seq:
        return ''
    bar_glyphs = _graphemes(bars) if (isinstance(bars, str) and bars) else list(_SPARK_BLOCKS)
    top = builtins.max(0, len(bar_glyphs) - 1)
    if width is not None and _is_number(width) and math.isfinite(width) and width > 0:
        w = builtins.max(1, int(round(width)))
        seq = _resample_series(seq, w)
    finite = [float(v) for v in seq if _is_number(v) and math.isfinite(v)]
    if not finite:
        return ' ' * len(seq)
    lo_arg = min_value if min_value is not None else min
    hi_arg = max_value if max_value is not None else max
    lo = float(lo_arg) if _is_number(lo_arg) and math.isfinite(lo_arg) else builtins.min(finite)
    hi = float(hi_arg) if _is_number(hi_arg) and math.isfinite(hi_arg) else builtins.max(finite)
    span = hi - lo

    is_grad = isinstance(color, (list, tuple)) and len(color) == 2 and isinstance(color[0], str) and isinstance(color[1], str)
    grad_a = _parse_chart_rgb(color[0]) if is_grad else None
    grad_b = _parse_chart_rgb(color[1]) if is_grad else None
    flat_rgb = None if is_grad else _parse_chart_rgb(color)

    out = []
    for v in seq:
        if not (_is_number(v) and math.isfinite(v)):
            out.append(' ')
            continue
        fv = float(v)
        if span <= 1e-12:
            t = 0.0 if (fv == 0.0 and lo_arg is None and hi_arg is None) else 0.5
        else:
            t = (fv - lo) / span
            t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
        idx = js_round(t * top)
        idx = 0 if idx < 0 else (top if idx > top else idx)
        ch = bar_glyphs[idx]
        if grad_a and grad_b:
            rgb = (
                int(round(grad_a[0] + (grad_b[0] - grad_a[0]) * t)),
                int(round(grad_a[1] + (grad_b[1] - grad_a[1]) * t)),
                int(round(grad_a[2] + (grad_b[2] - grad_a[2]) * t)),
            )
            out.append(_ansi_fg(rgb, ch))
        else:
            out.append(ch)
    joined = ''.join(out)
    return _ansi_fg(flat_rgb, joined) if flat_rgb else joined


def braille_chart(
    series,
    *,
    width=40,
    height=10,
    min_value=None,
    max_value=None,
    min=None,
    max=None,
    style='line',
    color=None,
    y_axis=True,
    axes=None,
    format_y=None,
    title=None,
    fill=False,
    labels=None,
    x_labels=None,
    legend=None,
    ansi=None,
):
    """High-resolution 2×4 Unicode Braille (`U+2800..U+28FF`) line/area chart matching JS `brailleChart()`.
    Accepts a sequence of numbers, a list of numeric sequences, or a list of series dicts
    `{'label': str, 'values': [...], 'color': ..., 'style': 'line'|'area'}`."""
    from .width import graphemes as _graphemes

    if series is None:
        return ''
    raw = list(series)
    if not raw:
        return ''

    if isinstance(raw[0], dict) and 'values' in raw[0]:
        series_list = [dict(item) for item in raw]
    elif any(isinstance(item, (list, tuple)) for item in raw):
        series_list = [{'values': list(s)} for s in raw if s is not None]
    else:
        series_list = [{'values': raw, 'style': style, 'color': color}]

    all_vals = [
        float(v)
        for s in series_list
        for v in (s.get('values') or ())
        if _is_number(v) and math.isfinite(v)
    ]
    if not all_vals:
        return ''

    cols = int(round(width))
    if cols < 2:
        cols = 2
    rows = int(round(height))
    if rows < 1:
        rows = 1
    px_w = cols * 2
    px_h = rows * 4

    lo_arg = min_value if min_value is not None else min
    hi_arg = max_value if max_value is not None else max
    lo = float(lo_arg) if _is_number(lo_arg) and math.isfinite(lo_arg) else sorted(all_vals)[0]
    hi = float(hi_arg) if _is_number(hi_arg) and math.isfinite(hi_arg) else sorted(all_vals)[-1]
    if hi - lo <= 1e-12:
        hi = lo + 1.0
    span = hi - lo

    any_color = any(s.get('color') for s in series_list) or bool(color)
    use_ansi = bool(ansi) if ansi is not None else any_color
    series_colors = [
        (_parse_chart_rgb(s.get('color') or color) or _DEFAULT_SERIES_PALETTE[idx % len(_DEFAULT_SERIES_PALETTE)])
        if use_ansi else None
        for idx, s in enumerate(series_list)
    ]

    grid = [0] * (cols * rows)
    owner = [-1] * (cols * rows)

    def plot(px, py, s_idx):
        if 0 <= px < px_w and 0 <= py < px_h:
            ci = (py >> 2) * cols + (px >> 1)
            grid[ci] |= _BRAILLE_BITS[py & 3][px & 1]
            owner[ci] = s_idx

    def draw_seg(x0, y0, x1, y1, s_idx):
        dx = abs(x1 - x0)
        sx = 1 if x0 < x1 else -1
        dy = -abs(y1 - y0)
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            plot(x0, y0, s_idx)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def to_dot_y(v):
        t = (v - lo) / span
        t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
        return (px_h - 1) - int(round(t * (px_h - 1)))

    zero_y = to_dot_y(0.0) if (lo <= 0.0 <= hi) else (px_h - 1)

    for s_idx, s in enumerate(series_list):
        vals = list(s.get('values') or ())
        if not vals:
            continue
        is_area = bool(fill) or (s.get('style') or style) == 'area'
        n = len(vals)
        prev = None
        for i, v in enumerate(vals):
            if not (_is_number(v) and math.isfinite(v)):
                prev = None
                continue
            px = (px_w // 2) if n == 1 else int(round((i / (n - 1)) * (px_w - 1)))
            py = to_dot_y(float(v))
            if prev is not None:
                draw_seg(prev[0], prev[1], px, py, s_idx)
                if is_area:
                    x_start = prev[0] if prev[0] < px else px
                    x_end = px if px > prev[0] else prev[0]
                    for fx in range(x_start, x_end + 1):
                        frac = 1.0 if px == prev[0] else (fx - prev[0]) / (px - prev[0])
                        iy = int(round(prev[1] + (py - prev[1]) * frac))
                        top_y = iy if iy < zero_y else zero_y
                        bot_y = zero_y if zero_y > iy else iy
                        for fy in range(top_y, bot_y + 1):
                            plot(fx, fy, s_idx)
            else:
                plot(px, py, s_idx)
                if is_area:
                    top_y = py if py < zero_y else zero_y
                    bot_y = zero_y if zero_y > py else py
                    for fy in range(top_y, bot_y + 1):
                        plot(px, fy, s_idx)
            prev = (px, py)

    chart_lines = []
    for r in range(rows):
        row_parts = []
        open_c = -1
        for c in range(cols):
            ci = r * cols + c
            bits = grid[ci]
            ch = chr(0x2800 + bits)
            c_owner = owner[ci] if bits > 0 else -1
            if use_ansi and c_owner != open_c:
                if open_c >= 0:
                    row_parts.append('\x1b[0m')
                if c_owner >= 0 and series_colors[c_owner] is not None:
                    cr, cg, cb = series_colors[c_owner]
                    row_parts.append(f'\x1b[38;2;{cr};{cg};{cb}m')
                open_c = c_owner
            row_parts.append(ch)
        if use_ansi and open_c >= 0:
            row_parts.append('\x1b[0m')
        chart_lines.append(''.join(row_parts))

    show_axes = bool(axes) if axes is not None else bool(y_axis)
    fmt_y = format_y or _fmt_chart_num
    eff_x_labels = x_labels if x_labels is not None else labels

    lines = []
    gutter = 0
    if show_axes:
        mid = (lo + hi) * 0.5
        y_map = {0: fmt_y(hi), rows - 1: fmt_y(lo)}
        if rows >= 3:
            y_map[(rows - 1) // 2] = fmt_y(mid)
        gutter = sorted(text_width(v) for v in y_map.values())[-1]
        if title:
            lines.append(' ' * (gutter + 2) + string(title))
        for r, row_str in enumerate(chart_lines):
            if r in y_map:
                lines.append(f'{pad_to(y_map[r], gutter, "right")} ┤{row_str}')
            else:
                lines.append(f'{" " * gutter} │{row_str}')
        if eff_x_labels or axes is True:
            lines.append(f'{" " * gutter} └{"─" * cols}')
    else:
        if title:
            lines.append(string(title))
        lines.extend(chart_lines)

    if eff_x_labels:
        pad_prefix = ' ' * (gutter + 2) if show_axes else ''
        lbls = [string(x) for x in eff_x_labels]
        if len(lbls) == 1:
            lines.append(pad_prefix + lbls[0])
        else:
            row_chars = [' '] * cols
            cursor = 0
            for idx, lbl in enumerate(lbls):
                w_lbl = text_width(lbl)
                anchor = (
                    (cursor if cursor > cols - w_lbl else cols - w_lbl)
                    if idx == len(lbls) - 1
                    else (cursor if cursor > int(round((idx * (cols - w_lbl)) / (len(lbls) - 1))) else int(round((idx * (cols - w_lbl)) / (len(lbls) - 1))))
                )
                if anchor >= cols and idx < len(lbls) - 1:
                    continue
                col = anchor
                for g in _graphemes(lbl):
                    gw = text_width(g)
                    if col < cols:
                        row_chars[col] = g
                    for s_i in range(1, gw):
                        if col + s_i < cols:
                            row_chars[col + s_i] = ''
                    col += gw
                cursor = col + 1
            lines.append(pad_prefix + ''.join(row_chars).rstrip())

    has_labels = any(s.get('label') for s in series_list)
    show_legend = has_labels if legend is None else bool(legend)
    if show_legend and has_labels:
        pad_prefix = ' ' * (gutter + 2) if show_axes else ''
        parts = []
        for idx, s in enumerate(series_list):
            if not s.get('label'):
                continue
            rgb = series_colors[idx]
            marker = _ansi_fg(rgb, '●') if rgb else '●'
            parts.append(f'{marker} {s["label"]}')
        if parts:
            lines.append(pad_prefix + '   '.join(parts))

    return '\n'.join(lines)


def bar_chart(
    items,
    *,
    width=40,
    max_value=None,
    max=None,
    show_values=True,
    format_value=None,
    bar_char='█',
    fractional=True,
    color=None,
    sort=None,
    title=None,
):
    """Horizontal Unicode bar chart with 1/8th sub-cell fractional precision (`▏▎▍▌▋▊▉█`),
    CJK/emoji-safe label alignment, optional sorting, and optional per-bar / default ANSI truecolor."""
    if items is None:
        return ''
    entries = []
    if isinstance(items, dict):
        for k, v in items.items():
            if _is_number(v) and math.isfinite(v):
                entries.append((string(k), float(v), None))
    else:
        for idx, item in enumerate(items):
            if isinstance(item, dict):
                lbl = string(item.get('label', item.get('name', idx + 1)))
                val = item.get('value', 0)
                if _is_number(val) and math.isfinite(val):
                    entries.append((lbl, float(val), item.get('color')))
            elif isinstance(item, (list, tuple)) and len(item) >= 2:
                val = item[1]
                if _is_number(val) and math.isfinite(val):
                    entries.append((string(item[0]), float(val), item[2] if len(item) > 2 else None))
            elif _is_number(item) and math.isfinite(item):
                entries.append((str(idx + 1), float(item), None))
    if not entries:
        return string(title) if title else ''

    if sort == 'desc':
        entries.sort(key=lambda triple: triple[1], reverse=True)
    elif sort == 'asc':
        entries.sort(key=lambda triple: triple[1])

    bar_w = int(round(width))
    if bar_w < 1:
        bar_w = 1
    max_arg = max_value if max_value is not None else max
    peak = (
        float(max_arg)
        if _is_number(max_arg) and math.isfinite(max_arg) and max_arg > 0
        else sorted([0.0, *(v for _, v, _ in entries)])[-1]
    )
    lbl_w = sorted(text_width(lbl) for lbl, _, _ in entries)[-1]
    fmt_val = format_value or _fmt_chart_num
    use_frac = bool(fractional) and bar_char == '█'
    default_rgb = _parse_chart_rgb(color)

    lines = []
    if title:
        lines.append(string(title))
    for lbl, val, item_color in entries:
        frac = 0.0 if peak <= 0 else (0.0 if val < 0 else (1.0 if val / peak > 1.0 else val / peak))
        if use_frac:
            eighths = int(round(frac * bar_w * 8))
            full, rem = divmod(eighths, 8)
            bar = '█' * full + _FRACTIONAL_BLOCKS[rem]
        else:
            bar = bar_char * int(round(frac * bar_w))
        rgb = _parse_chart_rgb(item_color) or default_rgb
        rendered_bar = _ansi_fg(rgb, bar) if (rgb and bar) else bar
        val_s = fmt_val(val)
        row = f'{pad_to(lbl, lbl_w, "left")} │ {rendered_bar}'
        if show_values:
            row = f'{row} {val_s}' if bar else f'{row}{val_s}'
        lines.append(row)
    return '\n'.join(lines)

