# Port of engine/src/headless/format.ts
#
# A grid as plain text, terminal colour, SVG or HTML. All strings.
import math
import re
from typing import Optional, Sequence

from .._js import number, to_fixed, trim


def grid_to_text(grid) -> str:
    """The grid as plain text, rows joined by newlines."""
    return '\n'.join(grid.lines)


def cells_of(line):
    """A row's characters, one per cell: code points, so sextants (outside the 16-bit plane) count as one cell."""
    return list(line)


def _cube(v):
    return 0 if v < 48 else 1 if v < 115 else min(5, math.floor((v - 35) / 40))


def _ansi(mode, colors, at, layer):
    if mode == 'truecolor':
        return f'{layer};2;{colors[at]};{colors[at + 1]};{colors[at + 2]}'
    return f'{layer};5;{16 + 36 * _cube(colors[at]) + 6 * _cube(colors[at + 1]) + _cube(colors[at + 2])}'


def grid_to_ansi(grid, color=None) -> str:
    """The grid for a terminal: each run of one colour opened once, the colour reset at the end of every row. `color`
    'truecolor' (24-bit, the default when the grid has colours), '256', or False for none. A grid with `backgrounds`
    (`to_block_grid` with `color`) sets each cell's background too."""
    backs, colors, alpha = getattr(grid, 'backgrounds', None), grid.colors, getattr(grid, 'alpha', None)
    mode = ('truecolor' if colors is not None or backs is not None else False) if color is None else color
    if not mode or (colors is None and backs is None):
        return grid_to_text(grid)
    rows = []
    for r, line in enumerate(grid.lines):
        out, opened = '', ''
        cells = cells_of(line)
        for c, ch in enumerate(cells):
            at = (r * grid.columns + c) * 3
            # Without backgrounds a space shows nothing, so the colour is left as it is across it.
            if backs is None and ch == ' ':
                out += ch
                continue
            # Where the picture does not cover a cell, the terminal's own background shows: all of it, or around the glyph.
            cover = alpha[r * grid.columns + c] if alpha is not None else 255
            if cover == 0:
                code = '0'
            elif cover < 255:
                code = f"49;{_ansi(mode, colors, at, 38) if colors is not None else '39'}"
            else:
                code = ';'.join(part for part in (_ansi(mode, colors, at, 38) if colors is not None else '', _ansi(mode, backs, at, 48) if backs is not None else '') if part)
            if code != opened and not (code == '0' and opened == ''):
                out += f'\x1b[{code}m'
                opened = code
            out += ch
        rows.append(f'{out}\x1b[0m' if opened and opened != '0' else out)
    return '\n'.join(rows)


_XML = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}


def escape_xml(text):
    return re.sub('[&<>"\']', lambda m: _XML[m.group(0)], text)


def _hex(colors, at):
    return '#' + ''.join(f'{colors[at + k]:02x}' for k in range(3))


FONT = "ui-monospace, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace"
NO_COLOR = ''


# Block elements as rectangles in a cell 8 wide and 24 high (eighths across, eighths, thirds and quarters down), and shades
# as a whole cell at a coverage.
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
        add(chr(0x2580 + k), [(0, 8, 24 - 3 * k, 24)])  # ▁ … ▇ lower eighths
    for k in range(1, 8):
        add(chr(0x2590 - k), [(0, k, 0, 24)])  # ▏ … ▉ left eighths
    add('▔', [(0, 8, 0, 3)])
    add('▕', [(7, 8, 0, 24)])
    add('░', [(0, 8, 0, 24)], 0.25)
    add('▒', [(0, 8, 0, 24)], 0.5)
    add('▓', [(0, 8, 0, 24)], 0.75)
    # Quadrants by bits: top-left 1, top-right 2, bottom-left 4, bottom-right 8.
    quad = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'
    quarter = [(0, 4, 0, 12), (4, 8, 0, 12), (0, 4, 12, 24), (4, 8, 12, 24)]
    for bits in range(1, 16):
        if quad[bits] not in blocks:
            add(quad[bits], [rect for i, rect in enumerate(quarter) if bits & (1 << i)])
    # Sextants (U+1FB00 …) by bits, rows top to bottom, left then right; four patterns are the blocks above.
    sixth = [(0, 4, 0, 8), (4, 8, 0, 8), (0, 4, 8, 16), (4, 8, 8, 16), (0, 4, 16, 24), (4, 8, 16, 24)]
    code = 0x1fb00
    for bits in range(1, 63):
        if bits not in (21, 42):
            add(chr(code), [rect for i, rect in enumerate(sixth) if bits & (1 << i)])
            code += 1
    return blocks


BLOCKS = _blocks()


def block_shape(ch):
    """A block element or shade as rectangles in an 8 × 24 cell, with a coverage for shades; None for other characters."""
    return BLOCKS.get(ch)


def _runs(grid, r, use_color, skip=None):
    """Runs of cells that share colours, so markup stays a few spans per row rather than one per character."""
    cells, out = cells_of(grid.lines[r]), []
    colors = grid.colors if use_color else None
    backs = getattr(grid, 'backgrounds', None) if use_color else None
    alpha = getattr(grid, 'alpha', None)
    for c, ch in enumerate(cells):
        if skip is not None and skip(ch):
            ch = ' '
        at = (r * grid.columns + c) * 3
        clear = alpha[r * grid.columns + c] < 255 if alpha is not None else False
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
    """A cell's size in px: a line high, and as wide as the grid's cell aspect makes it, so the picture keeps its proportions
    (characters are spread to it with textLength); a grid without one takes a monospace font's 0.6 em."""
    size = 12 if font_size is None else font_size
    lead = size * (1 if line_height is None else line_height)
    aspect = getattr(grid, 'cell_aspect', None)
    return size, lead, lead / aspect if aspect and aspect > 0 else size * 0.6


def _svg_body(grid, o, width):
    """The SVG body of one grid: backgrounds, block shapes and text, in px."""
    _, lead, advance = _cell_of(grid, o['font_size'], o['line_height'])
    backgrounds = getattr(grid, 'backgrounds', None)
    use_color = o['color'] is not False and (grid.colors is not None or backgrounds is not None)
    shapes = o['blocks'] != 'text'
    out = ''
    # Cell backgrounds: one rectangle per run of a colour in a row, joined into a path per colour.
    backs = backgrounds if use_color else None
    alpha = getattr(grid, 'alpha', None)
    if backs is not None:
        paths = {}

        def back_at(r, c):
            """A cell's background colour, or '' where the picture leaves it clear."""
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
    # Block elements: per sub-row of a row, runs of covered eighths in one colour; runs that repeat down the row grow taller.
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
    text_uses = use_color and grid.colors is not None
    for r in range(grid.rows):
        parts = _runs(grid, r, text_uses, (lambda ch: ch in BLOCKS) if shapes else None)
        if all(trim(run['text']) == '' for run in parts):
            continue
        # Spaces as no-break spaces: an SVG placed inside HTML collapses ordinary ones whatever xml:space says.
        spans = ''.join(
            f"<tspan fill=\"{run['color']}\">{escape_xml(run['text']).replace(' ', chr(0xa0))}</tspan>" if run['color']
            else escape_xml(run['text']).replace(' ', chr(0xa0)) for run in parts)
        out += f'<text x="0" y="{to_fixed((r + 0.8) * lead, 2)}" textLength="{number(width)}" lengthAdjust="spacing">{spans}</text>'
    return out


def _svg_frame(grid, o):
    size, lead, advance = _cell_of(grid, o['font_size'], o['line_height'])
    return size, math.ceil(advance * grid.columns), math.ceil(lead * grid.rows)


def _svg_open(grid, o, width, height, size, style=''):
    """The SVG's opening, styles and ground, shared by still and animated SVGs."""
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
    """The grid as a standalone SVG, sized in px: text rows laid out by the font's own advance with `textLength`, so the art
    keeps its shape in any monospace font, and block elements drawn as exact shapes (`blocks` 'shapes', the default, or
    'text'). `font_size` default 12, `line_height` default 1. `ink` is the text colour for a grid without colours (or with
    `color=False`); `background` a fill (default transparent); `dark` {'ink', 'background'} for readers who prefer a dark
    scheme; `title` an accessible name (without one the SVG is marked aria-hidden)."""
    o = _markup(font_family, font_size, line_height, ink, background, color, dark, blocks, title)
    size, width, height = _svg_frame(grid, o)
    return f'{_svg_open(grid, o, width, height, size)}{_svg_body(grid, o, width)}</g></svg>'


def grids_to_animated_svg(grids: Sequence, fps: Optional[float] = None, delays: Optional[Sequence[float]] = None, loop: bool = True, **markup) -> str:
    """Grids as one animated SVG: each frame shown in turn by CSS alone, no script, so it plays where SVGs are shown as
    images (a README, a docs page). Under prefers-reduced-motion it holds the first frame. `fps` default 12; `delays` how
    long each frame shows, in ms; `loop` False plays once and holds the last frame. Takes grid_to_svg's options too."""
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
    total = 0
    for d in durations:
        total += d

    def seconds(ms):
        return f'{to_fixed(ms / 1000, 4)}s'

    # One keyframe rule for each length a frame shows: visible for its share of the loop, hidden for the rest.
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
    """The grid as a <pre>, coloured with spans when the grid has colours. Mark it aria-hidden or give it a label where it is
    used."""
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
