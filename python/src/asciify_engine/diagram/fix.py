# Port of engine/src/diagram/fix.ts
#
# Lines up a box-drawing diagram whose edges wander: a row one column too wide because an emoji or a CJK character takes
# two columns, a right edge drawn a space short, a bottom border one dash long. Each box or table is found by its top
# border; the column its rows mostly agree on for each edge is kept, and every row is padded or trimmed (spaces in its
# cells, lines in its borders) so its edges fall there. Text is never cut: a row that cannot fit is left as it was.
from dataclasses import dataclass

from .._js import trim_end
from .width import grapheme_width, graphemes

TL, TR, BL, BR = '┌╭╔┏╒╓+', '┐╮╗┓╕╖+', '└╰╚┗╘╙+', '┘╯╝┛╛╜+'
H = '─═━┄┈╌┅┉╍-='
V = '│║┃┆┊╎┇┋╏|'
TD, TU, LJ, RJ, X = '┬╦┳╤╥', '┴╩┻╧╨', '├╠┣╞╟', '┤╣┫╡╢', '┼╬╋╪╫'


def _at(row, i):
    """row[i] as JavaScript reads it: None past either end."""
    return row[i] if 0 <= i < len(row) else None


def columns(line):
    """A row as columns: a wide character fills two (the second is ''), a zero-width one joins the column before it."""
    out = []
    for g in graphemes(line):
        w = grapheme_width(g)
        if w == 0 and out:
            out[-1] += g
        elif w == 2:
            out.extend((g, ''))
        else:
            out.append(g)
    return out


def has(chars, c):
    """Whether `c` is one of `chars` (an empty cell, the second half of a wide character, never is)."""
    return bool(c) and c in chars


def is_h(c):
    return has(H, c)


def is_v(c):
    return has(V, c)


@dataclass
class Frame:
    top: int
    bottom: int
    left: int
    right: int


def frames(grid):
    """The boxes and tables in the grid: top border, bottom border, left and right edge as the top border has them."""
    found = []
    for r, row in enumerate(grid):
        for c in range(len(row)):
            if not has(TL, row[c]) or not is_h(_at(row, c + 1)):
                continue
            # Along the top border to its corner: lines, junctions and a title, never an edge.
            right, lines = -1, 0
            for k in range(c + 1, len(row)):
                ch = row[k]
                if ch == '':
                    continue
                if has(TR, ch) and not (ch == '+' and is_h(_at(row, k + 1))):
                    right = k
                    break
                if is_h(ch):
                    lines += 1
                    continue
                if ch == '+' or has(TD, ch):
                    continue
                if is_v(ch) or has(TL, ch):
                    break
            if right < 0 or lines < 2:
                continue
            # Down the left edge to the bottom corner, allowing the edge to wander a little.
            bottom = -1
            k = r + 1
            while k < len(grid) and bottom < 0:
                near = nearest(grid[k], c, 3, lambda ch: is_v(ch) or has(LJ, ch) or has(BL, ch) or ch == '+')
                if near < 0:
                    break
                after = _at(grid[k], near + 1)
                if has(BL, grid[k][near]) and (is_h(after) or has(TU, after if after is not None else '')):
                    # An ASCII rule (+----+) with a row of cells right under it is a table's inner rule, not its bottom.
                    below = nearest(grid[k + 1], c, 3, is_v) if grid[k][near] == '+' and k + 1 < len(grid) else -1
                    if below < 0:
                        bottom = k
                k += 1
            if bottom > r:
                found.append(Frame(r, bottom, c, right))
    return found


def nearest(row, at, tol, test):
    """The column within `tol` of `at` holding a character `test` accepts, nearest first; -1 if none."""
    for d in range(tol + 1):
        if at - d >= 0 and test(_at(row, at - d) or ''):
            return at - d
        if d and test(_at(row, at + d) or ''):
            return at + d
    return -1


def mode(values, prefer):
    counts = {}
    for v in values:
        counts[v] = counts.get(v, 0) + 1
    best, most = prefer, counts.get(prefer, 0)
    for v, n in counts.items():
        if n > most:
            best, most = v, n
    return best


def is_border_row(row, at):
    ch = _at(row, at)
    return has(TL, ch) or has(BL, ch) or has(LJ, ch) or (ch == '+' and is_h(_at(row, at + 1)))


def need(stretch, border):
    """Columns a stretch needs: its text without the padding or line after it, plus one column of that padding."""
    k = len(stretch)
    while k > 0 and (is_h(stretch[k - 1]) if border else stretch[k - 1] == ' '):
        k -= 1
    return k + (1 if k < len(stretch) else 0)


def align(grid, f, inside):
    """One frame lined up: returns the rows it changed, or None when it was already in line or cannot be fixed. `inside` are
    the frames within it, whose edges are skipped when reading its rows."""
    rows = range(f.top, f.bottom + 1)
    # How many inner columns a table has: the junctions in its top border.
    count = 0
    for k in range(f.left + 1, f.right):
        if has(TD, grid[f.top][k]) or (grid[f.top][k] == '+' and is_h(_at(grid[f.top], k + 1))):
            count += 1

    # Each row's edges as drawn.
    def edges_of(r):
        row = grid[r]
        left = nearest(row, f.left, 3, lambda ch: is_v(ch) or has(TL, ch) or has(BL, ch) or has(LJ, ch) or ch == '+')
        if left < 0:
            return None
        border = is_border_row(row, left)
        bars = []
        if border:
            # A border runs from its corner past its junctions to the first closing corner.
            for k in range(left + 1, len(row)):
                ch = row[k]
                if ch == '':
                    continue
                if (not is_h(_at(row, k + 1))) if ch == '+' else (has(TR, ch) or has(BR, ch) or has(RJ, ch)):
                    bars.append(k)
                    break
                if has(TD, ch) or has(TU, ch) or has(X, ch) or ch == '+':
                    bars.append(k)
                elif is_v(ch) or has(TL, ch) or has(BL, ch):
                    return None
            end = row[bars[-1]] if bars else None
            if not bars or not (has(TR, end) or has(BR, end) or has(RJ, end) or end == '+'):
                return None
        else:
            # The bars after the left edge, the edges of boxes nested inside skipped; this frame's are the first ones.
            skip = set()
            for g in inside:
                if g.top < r < g.bottom:
                    skip.add(g.left)
                    skip.add(g.right)
            k = left + 1
            while k < len(row) and len(bars) < count + 1:
                if (is_v(row[k]) or has(RJ, row[k])) and k not in skip:
                    bars.append(k)
                k += 1
            if not bars:
                return None
        return {'row': r, 'left': left, 'bars': bars, 'border': border}

    seen = [edges_of(r) for r in rows]
    if any(s is None for s in seen):
        return None
    edges = seen
    L = mode([e['left'] for e in edges], f.left)
    # Each column's width: where most rows have it, but never less than the widest content needs.
    full = [e for e in edges if len(e['bars']) == count + 1]
    if not full:
        return None

    def points(e):
        return [e['left'], *e['bars']]

    gaps = []
    for s in range(count + 1):
        spans = [points(e)[s + 1] - points(e)[s] - 1 for e in full]
        needs = [need(grid[e['row']][points(e)[s] + 1:points(e)[s + 1]], e['border']) for e in full]
        gaps.append(max(mode(spans, spans[0]), *needs))
    targets = [L]
    for gap in gaps:
        targets.append(targets[-1] + 1 + gap)
    R = targets[-1]
    # A row with fewer bars (a cell spanning columns) needs its whole width.
    for e in edges:
        if len(e['bars']) != count + 1:
            R = max(R, L + 1 + need(grid[e['row']][e['left'] + 1:e['bars'][-1]], e['border']))
    if R != targets[-1]:
        # The last column takes the extra width.
        targets[-1] = R
    changed = []
    for e in edges:
        full_row = len(e['bars']) == count + 1
        current = points(e) if full_row else [e['left'], e['bars'][-1]]
        want = targets if full_row else [L, R]
        if all(t == current[k] for k, t in enumerate(want)):
            continue
        nxt = refit(grid[e['row']], current, want, e['border'])
        if nxt is None:
            continue
        grid[e['row']] = nxt
        changed.append(e['row'])
    return changed or None


def refit(row, current, targets, border):
    """A row with its edges moved from `current` to `targets` by padding or trimming each stretch between them."""
    out = row[:current[0]]
    # Before the first edge: spaces may come or go.
    if current[0] != targets[0]:
        d = targets[0] - current[0]
        if d > 0:
            out.extend([' '] * d)
        else:
            for _ in range(-d):
                if not out or out[-1] != ' ':
                    return None
                out.pop()
    for k in range(len(current)):
        out.append(row[current[k]])
        if k == len(current) - 1:
            break
        stretch = row[current[k] + 1:current[k + 1]]
        want = targets[k + 1] - targets[k] - 1
        fitted = fit(stretch, want, border)
        if fitted is None:
            return None
        out.extend(fitted)
    out.extend(row[current[-1] + 1:])
    return out


def fit(stretch, want, border):
    """A stretch made `want` columns wide: borders by their own line character, cells by spaces at the end (then the start)."""
    out = list(stretch)
    if len(out) == want:
        return out
    if border:
        line = next((ch for ch in out if is_h(ch)), '─')
        while len(out) < want:
            out.append(line)
        while len(out) > want:
            at = len(out) - 1 - out[::-1].index(line) if line in out else -1
            if at < 0 or not is_h(out[at]):
                return None
            del out[at]
        return out
    while len(out) < want:
        out.append(' ')
    while len(out) > want:
        if _at(out, len(out) - 1) == ' ' and _at(out, len(out) - 2) == ' ':
            out.pop()
        elif _at(out, len(out) - 1) == ' ' and len(out) - 1 > 0 and any(ch != ' ' for ch in out[:-1]):
            # The last space before the edge goes only when another space can take its place at the start.
            if _at(out, 0) == ' ' and _at(out, 1) == ' ':
                out.pop(0)
            else:
                out.pop()
        elif _at(out, 0) == ' ' and _at(out, 1) == ' ':
            out.pop(0)
        else:
            return None
    return out


@dataclass
class FixResult:
    #: The diagram, lined up.
    text: str
    #: How many lines changed.
    changed: int
    #: Boxes and tables found.
    boxes: int


def fix_diagram(text):
    """Lines up a box-drawing diagram (Unicode or `+--+` ASCII): boxes, nested boxes, side-by-side boxes and tables whose edges
    wander because of emoji, CJK characters or miscounted spaces. Text and everything outside the boxes are kept."""
    lines = text.replace('\r\n', '\n').split('\n')
    grid = [columns(line.replace('\t', '    ')) for line in lines]
    touched = set()
    found = len(frames(grid))
    # One frame at a time, narrowest first (inner boxes before the boxes around them), found again after each: a fix moves
    # whatever stands to its right.
    for _ in range(200):
        every = sorted(frames(grid), key=lambda f: (f.right - f.left, f.left, f.top))
        found = max(found, len(every))
        fixed = False
        for f in every:
            inside = [g for g in every if g is not f and g.top > f.top and g.bottom < f.bottom and g.left > f.left and g.right < f.right]
            changed = align(grid, f, inside)
            if changed:
                touched.update(changed)
                fixed = True
                break
        if not fixed:
            break
    out = [trim_end(''.join(row)) if r in touched else lines[r] for r, row in enumerate(grid)]
    return FixResult('\n'.join(out), sum(1 for r in touched if out[r] != lines[r]), found)
