# Port of engine/src/diagram/draw.ts
import math
import re

from .._js import string, trim, trim_end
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

