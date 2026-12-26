# Port of engine/src/headless/canvas.ts
#
# Pure, zero-dependency, multi-layer ASCII art canvas, drawing primitives (Bresenham lines with smart
# box-drawing junction merging, rects, ellipses, wrapped/aligned grapheme-aware text, flood fill, blitting),
# region copy/paste, transforms, undo/redo history, incremental grid diffing, and animation timelines.
import json
import math
import re
from array import array
from dataclasses import dataclass
from typing import Any, List, Optional, Sequence, Tuple, Union

from .._js import js_round
from ..diagram.width import grapheme_width, graphemes, text_width
from .format import grid_to_ansi, grid_to_html, grid_to_svg, grid_to_text, grids_to_animated_svg
from .grid import AsciiGrid

RgbColor = Tuple[int, int, int]
_UNSET = object()

_HEX_RE = re.compile(r'^#([0-9a-f]{3}|[0-9a-f]{6})$', re.IGNORECASE)
_RGB_RE = re.compile(r'^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)', re.IGNORECASE)


@dataclass
class CanvasCell:
    ch: str
    fg: Optional[RgbColor] = None
    bg: Optional[RgbColor] = None
    alpha: int = 255


@dataclass
class CanvasLayerInfo:
    id: str
    name: str
    visible: bool
    locked: bool
    opacity: float
    blend_mode: str
    offset_x: int
    offset_y: int


@dataclass
class CanvasRegion:
    width: int
    height: int
    cells: List[CanvasCell]


@dataclass
class AsciiCellPatch:
    x: int
    y: int
    ch: str
    fg: Optional[RgbColor]
    bg: Optional[RgbColor]
    alpha: Optional[int] = None


@dataclass
class AsciiGridDiff:
    columns: int
    rows: int
    patches: List[AsciiCellPatch]
    count: int


@dataclass
class AsciiTimelineFrame:
    id: str
    canvas: 'AsciiCanvas'
    duration_ms: int


def _parse_color(value: Any) -> Optional[RgbColor]:
    if value is None:
        return None
    if isinstance(value, (tuple, list)) and len(value) >= 3:
        return (
            max(0, min(255, js_round(float(value[0]) if value[0] is not None else 0))),
            max(0, min(255, js_round(float(value[1]) if value[1] is not None else 0))),
            max(0, min(255, js_round(float(value[2]) if value[2] is not None else 0))),
        )
    if not isinstance(value, str):
        return None
    s = value.strip()
    m = _HEX_RE.match(s)
    if m:
        h = m.group(1)
        if len(h) == 3:
            return int(h[0] * 2, 16), int(h[1] * 2, 16), int(h[2] * 2, 16)
        return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    m = _RGB_RE.match(s)
    if m:
        return (
            max(0, min(255, int(m.group(1)))),
            max(0, min(255, int(m.group(2)))),
            max(0, min(255, int(m.group(3)))),
        )
    return None


_BORDERS = {
    'single': {'tl': '┌', 'tr': '┐', 'bl': '└', 'br': '┘', 'h': '─', 'v': '│'},
    'rounded': {'tl': '╭', 'tr': '╮', 'bl': '╰', 'br': '╯', 'h': '─', 'v': '│'},
    'double': {'tl': '╔', 'tr': '╗', 'bl': '╚', 'br': '╝', 'h': '═', 'v': '║'},
    'heavy': {'tl': '┏', 'tr': '┓', 'bl': '┗', 'br': '┛', 'h': '━', 'v': '┃'},
    'ascii': {'tl': '+', 'tr': '+', 'bl': '+', 'br': '+', 'h': '-', 'v': '|'},
}

# Bitmask for box-drawing auto-join: 1=N, 2=E, 4=S, 8=W
_BOX_JOIN_TABLES = {
    'single': (' ', '│', '─', '└', '│', '│', '┌', '├', '─', '┘', '─', '┴', '┐', '┤', '┬', '┼'),
    'rounded': (' ', '│', '─', '╰', '│', '│', '╭', '├', '─', '╯', '─', '┴', '╮', '┤', '┬', '┼'),
    'double': (' ', '║', '═', '╚', '║', '║', '╔', '╠', '═', '╝', '═', '╩', '╗', '╣', '╦', '╬'),
    'heavy': (' ', '┃', '━', '┗', '┃', '┃', '┏', '┣', '━', '┛', '━', '┻', '┓', '┫', '┳', '╋'),
    'ascii': (' ', '|', '-', '+', '|', '|', '+', '+', '-', '+', '-', '+', '+', '+', '+', '+'),
}

_CHAR_TO_MASK = {}
for _tbl in _BOX_JOIN_TABLES.values():
    for _mask in range(1, 16):
        _ch = _tbl[_mask]
        if _mask > _CHAR_TO_MASK.get(_ch, 0):
            _CHAR_TO_MASK[_ch] = _mask


def _parse_alpha(value: Any) -> int:
    if value is None:
        return 255
    try:
        v = float(value)
    except (TypeError, ValueError):
        return 255
    if not math.isfinite(v):
        return 255
    return max(0, min(255, js_round(max(0.0, min(1.0, v)) * 255.0)))


class _InternalLayer:
    __slots__ = ('id', 'name', 'visible', 'locked', 'opacity', 'blend_mode', 'offset_x', 'offset_y', 'chars', 'flags', 'fg', 'bg', 'alpha')

    def __init__(self, layer_id: str, name: str, size: int, visible: bool = True, locked: bool = False,
                 opacity: float = 1.0, blend_mode: str = 'normal', offset_x: int = 0, offset_y: int = 0):
        self.id = layer_id
        self.name = name
        self.visible = bool(visible)
        self.locked = bool(locked)
        self.opacity = float(opacity)
        self.blend_mode = blend_mode
        self.offset_x = js_round(offset_x)
        self.offset_y = js_round(offset_y)
        self.chars = [''] * size
        # Bit 0 = has fg, Bit 1 = has bg, Bit 2 = wide-char continuation cell, Bit 3 = explicit cell alpha (< 255)
        self.flags = bytearray(size)
        self.fg = bytearray(size * 3)
        self.bg = bytearray(size * 3)
        self.alpha = bytearray(b'\xff' * size)

    def clone(self) -> '_InternalLayer':
        copy = _InternalLayer(self.id, self.name, 0, self.visible, self.locked, self.opacity, self.blend_mode, self.offset_x, self.offset_y)
        copy.chars = self.chars.copy()
        copy.flags = bytearray(self.flags)
        copy.fg = bytearray(self.fg)
        copy.bg = bytearray(self.bg)
        copy.alpha = bytearray(self.alpha)
        return copy

    def to_info(self) -> CanvasLayerInfo:
        return CanvasLayerInfo(self.id, self.name, self.visible, self.locked, self.opacity, self.blend_mode, self.offset_x, self.offset_y)


def _sanitize_wide_cont(l: _InternalLayer, cols: int, rows: int) -> None:
    """Clears any orphaned wide-char continuation flags (`flags & 4`) after geometric transforms."""
    for y in range(rows):
        row = y * cols
        for x in range(cols):
            i = row + x
            if l.flags[i] & 4:
                if x == 0 or not (l.chars[i - 1] and grapheme_width(l.chars[i - 1]) == 2) or (l.flags[i - 1] & 4):
                    l.chars[i] = ''
                    l.flags[i] = 0
                    l.alpha[i] = 255


def _blend_rgb(dr: int, dg: int, db: int, sr: int, sg: int, sb: int, alpha: float, mode: str) -> RgbColor:
    r, g, b = float(sr), float(sg), float(sb)
    if mode == 'brighten':
        r, g, b = float(max(dr, sr)), float(max(dg, sg)), float(max(db, sb))
    elif mode == 'darken':
        r, g, b = float(min(dr, sr)), float(min(dg, sg)), float(min(db, sb))
    elif mode == 'multiply':
        r, g, b = (dr * sr) / 255.0, (dg * sg) / 255.0, (db * sb) / 255.0
    if alpha >= 0.999:
        return js_round(r), js_round(g), js_round(b)
    inv = 1.0 - alpha
    return js_round(dr * inv + r * alpha), js_round(dg * inv + g * alpha), js_round(db * inv + b * alpha)


def _rect_tuple(rect: Any) -> Tuple[int, int, int, int]:
    if isinstance(rect, dict):
        return js_round(rect['x']), js_round(rect['y']), js_round(rect['width']), js_round(rect['height'])
    if isinstance(rect, (tuple, list)):
        return js_round(rect[0]), js_round(rect[1]), js_round(rect[2]), js_round(rect[3])
    return js_round(rect.x), js_round(rect.y), js_round(rect.width), js_round(rect.height)


class AsciiCanvas:
    """Mutable multi-layer ASCII art canvas with drawing primitives, box-drawing junction merging,
    flood fill, region copy/paste, transforms, undo/redo history, and export to Grid/Text/ANSI/SVG/HTML/JSON."""

    def __init__(self, columns: int, rows: int, *, background: str = 'dark', cell_aspect: float = 2.0,
                 empty_char: str = ' ', max_history: int = 100):
        self._cols = max(1, js_round(columns))
        self._rows = max(1, js_round(rows))
        self._background = 'light' if background == 'light' else 'dark'
        self._cell_aspect = float(cell_aspect)
        self._empty_char = empty_char
        self._max_history = max(0, js_round(max_history))
        self._seq = 1
        first = _InternalLayer(self._next_id(), 'Layer 1', self._cols * self._rows)
        self._layers: List[_InternalLayer] = [first]
        self._active_id: str = first.id
        self._undo_stack: list = []
        self._redo_stack: list = []

    def _next_id(self) -> str:
        lid = f'layer-{self._seq}'
        self._seq += 1
        return lid

    @property
    def columns(self) -> int:
        return self._cols

    @property
    def rows(self) -> int:
        return self._rows

    @property
    def background(self) -> str:
        return self._background

    @property
    def cell_aspect(self) -> float:
        return self._cell_aspect

    @property
    def active_layer_id(self) -> str:
        return self._active_id

    @property
    def can_undo(self) -> bool:
        return len(self._undo_stack) > 0

    @property
    def can_redo(self) -> bool:
        return len(self._redo_stack) > 0

    def _find_layer(self, layer_id: Optional[str] = None) -> Optional[_InternalLayer]:
        target = self._active_id if layer_id is None else layer_id
        for l in self._layers:
            if l.id == target:
                return l
        return None

    def _writable_layer(self, layer_id: Optional[str] = None) -> Optional[_InternalLayer]:
        l = self._find_layer(layer_id)
        return l if (l is not None and not l.locked) else None

    def _take_snapshot(self) -> dict:
        return {
            'columns': self._cols,
            'rows': self._rows,
            'active_layer_id': self._active_id,
            'layers': [l.clone() for l in self._layers],
        }

    def _restore_snapshot(self, snap: dict) -> None:
        self._cols = snap['columns']
        self._rows = snap['rows']
        self._active_id = snap['active_layer_id']
        self._layers = [l.clone() for l in snap['layers']]

    def _write_cell_raw(self, l: _InternalLayer, x: int, y: int, ch: str, fg: Any, bg: Any,
                        cell_alpha: int = 255, occupy_wide: bool = True) -> None:
        if x < 0 or x >= self._cols or y < 0 or y >= self._rows:
            return
        i = y * self._cols + x
        if (l.flags[i] & 4) and x > 0:
            l.chars[i - 1] = ''
            l.flags[i - 1] &= ~4
        if l.chars[i] and grapheme_width(l.chars[i]) == 2 and x + 1 < self._cols and (l.flags[i + 1] & 4):
            l.chars[i + 1] = ''
            l.flags[i + 1] = 0
            l.alpha[i + 1] = 255
        l.flags[i] &= ~4
        l.chars[i] = ch
        a8 = max(0, min(255, js_round(cell_alpha)))
        l.alpha[i] = a8
        if a8 < 255:
            l.flags[i] |= 8
        else:
            l.flags[i] &= ~8
        c3 = i * 3
        if fg is not _UNSET:
            if fg is None:
                l.flags[i] &= ~1
            else:
                l.flags[i] |= 1
                l.fg[c3], l.fg[c3 + 1], l.fg[c3 + 2] = fg[0], fg[1], fg[2]
        if bg is not _UNSET:
            if bg is None:
                l.flags[i] &= ~2
            else:
                l.flags[i] |= 2
                l.bg[c3], l.bg[c3 + 1], l.bg[c3 + 2] = bg[0], bg[1], bg[2]
        if occupy_wide and ch and grapheme_width(ch) == 2 and x + 1 < self._cols:
            ni = i + 1
            if l.chars[ni] and grapheme_width(l.chars[ni]) == 2 and x + 2 < self._cols and (l.flags[ni + 1] & 4):
                l.chars[ni + 1] = ''
                l.flags[ni + 1] = 0
                l.alpha[ni + 1] = 255
            l.chars[ni] = ''
            l.flags[ni] = 4 | (8 if a8 < 255 else 0)
            l.alpha[ni] = a8
            if fg is not _UNSET and fg is not None:
                l.flags[ni] |= 1
                l.fg[ni * 3], l.fg[ni * 3 + 1], l.fg[ni * 3 + 2] = fg[0], fg[1], fg[2]
            if bg is not _UNSET and bg is not None:
                l.flags[ni] |= 2
                l.bg[ni * 3], l.bg[ni * 3 + 1], l.bg[ni * 3 + 2] = bg[0], bg[1], bg[2]

    def _read_cell_raw(self, l: _InternalLayer, x: int, y: int) -> CanvasCell:
        if x < 0 or x >= self._cols or y < 0 or y >= self._rows:
            return CanvasCell('', None, None, 255)
        i = y * self._cols + x
        fl = l.flags[i]
        c3 = i * 3
        return CanvasCell(
            l.chars[i],
            (l.fg[c3], l.fg[c3 + 1], l.fg[c3 + 2]) if (fl & 1) else None,
            (l.bg[c3], l.bg[c3 + 1], l.bg[c3 + 2]) if (fl & 2) else None,
            l.alpha[i],
        )

    def _composite_grid(self):
        cols, rows = self._cols, self._rows
        n = cols * rows
        chars = [self._empty_char] * n
        has_fg = bytearray(n)
        has_bg = bytearray(n)
        wide_cont = bytearray(n)
        comp_alpha = array('f', bytes(4 * n))
        fg = bytearray(n * 3)
        bg = bytearray(n * 3)
        any_fg = False
        any_bg = False
        any_explicit_alpha = False
        default_ink = 235 if self._background == 'dark' else 24
        default_ground = 12 if self._background == 'dark' else 248

        for l in self._layers:
            if not l.visible or l.opacity <= 0:
                continue
            layer_opacity = max(0.0, min(1.0, l.opacity))
            if layer_opacity < 1.0:
                any_explicit_alpha = True
            mode = l.blend_mode
            ox, oy = l.offset_x, l.offset_y
            for sy in range(rows):
                dy = sy + oy
                if dy < 0 or dy >= rows:
                    continue
                s_row, d_row = sy * cols, dy * cols
                for sx in range(cols):
                    dx = sx + ox
                    if dx < 0 or dx >= cols:
                        continue
                    si = s_row + sx
                    ch = l.chars[si]
                    fl = l.flags[si]
                    has_explicit_cell_alpha = (fl & 8) != 0
                    if has_explicit_cell_alpha:
                        any_explicit_alpha = True
                    if ch == '' and (fl & 7) == 0 and mode != 'replace':
                        continue
                    di = d_row + dx
                    s3, d3 = si * 3, di * 3
                    if ch == '' and (fl & 7) == 0:
                        cell_alpha = (l.alpha[si] / 255.0 if has_explicit_cell_alpha else 0.0) * layer_opacity
                    else:
                        cell_alpha = (l.alpha[si] / 255.0 if has_explicit_cell_alpha else 1.0) * layer_opacity
                    if mode == 'replace':
                        comp_alpha[di] = cell_alpha
                    else:
                        comp_alpha[di] = cell_alpha + comp_alpha[di] * (1.0 - cell_alpha)
                    if fl & 4:
                        wide_cont[di] = 1
                        chars[di] = ''
                    elif ch != '' or mode == 'replace':
                        if wide_cont[di] and dx > 0:
                            chars[di - 1] = self._empty_char
                        src_has_cont = (sx + 1 < cols) and ((l.flags[si + 1] & 4) != 0)
                        if dx + 1 < cols and wide_cont[di + 1] and not src_has_cont:
                            wide_cont[di + 1] = 0
                            chars[di + 1] = self._empty_char
                        wide_cont[di] = 0
                        chars[di] = ch or self._empty_char
                        if src_has_cont and dx + 1 < cols:
                            wide_cont[di + 1] = 1
                            chars[di + 1] = ''
                    if fl & 1:
                        any_fg = True
                        if has_fg[di]:
                            r, g, b = _blend_rgb(fg[d3], fg[d3 + 1], fg[d3 + 2], l.fg[s3], l.fg[s3 + 1], l.fg[s3 + 2], cell_alpha, mode)
                        else:
                            r, g, b = _blend_rgb(default_ink, default_ink, default_ink, l.fg[s3], l.fg[s3 + 1], l.fg[s3 + 2], cell_alpha, mode)
                            has_fg[di] = 1
                        fg[d3], fg[d3 + 1], fg[d3 + 2] = r, g, b
                    elif mode == 'replace':
                        has_fg[di] = 0
                    if fl & 2:
                        any_bg = True
                        if has_bg[di]:
                            r, g, b = _blend_rgb(bg[d3], bg[d3 + 1], bg[d3 + 2], l.bg[s3], l.bg[s3 + 1], l.bg[s3 + 2], cell_alpha, mode)
                        else:
                            r, g, b = _blend_rgb(default_ground, default_ground, default_ground, l.bg[s3], l.bg[s3 + 1], l.bg[s3 + 2], cell_alpha, mode)
                            has_bg[di] = 1
                        bg[d3], bg[d3 + 1], bg[d3 + 2] = r, g, b
                    elif mode == 'replace':
                        has_bg[di] = 0

        if any_fg:
            for i in range(n):
                if not has_fg[i]:
                    c3 = i * 3
                    fg[c3] = fg[c3 + 1] = fg[c3 + 2] = default_ink
        # Emit `alpha` when any cell has < 255 alpha OR when some cells have `backgrounds` while others stay transparent.
        # Never backfill transparent cells in `bg` with an opaque default ground colour.
        out_alpha: Optional[bytes] = None
        if any_bg or any_explicit_alpha:
            a_arr = bytearray(n)
            any_sub_opaque = False
            for i in range(n):
                a8 = max(0, min(255, js_round(comp_alpha[i] * 255.0)))
                if any_bg and not has_bg[i] and a8 == 255:
                    a8 = 0 if (chars[i] == self._empty_char and not has_fg[i]) else 254
                a_arr[i] = a8
                if a8 < 255:
                    any_sub_opaque = True
            if any_sub_opaque:
                out_alpha = bytes(a_arr)
        return chars, (bytes(fg) if any_fg else None), (bytes(bg) if any_bg else None), out_alpha, has_fg, has_bg, wide_cont

    # ── Layer management ──

    def list_layers(self) -> List[CanvasLayerInfo]:
        return [l.to_info() for l in self._layers]

    def get_layer(self, layer_id: Optional[str] = None) -> Optional[CanvasLayerInfo]:
        l = self._find_layer(layer_id)
        return l.to_info() if l is not None else None

    def add_layer(self, *, id: Optional[str] = None, name: Optional[str] = None, visible: bool = True,
                  locked: bool = False, opacity: float = 1.0, blend_mode: str = 'normal',
                  offset_x: int = 0, offset_y: int = 0) -> CanvasLayerInfo:
        lid = id if (id and not any(l.id == id for l in self._layers)) else self._next_id()
        l = _InternalLayer(lid, name if name is not None else f'Layer {len(self._layers) + 1}',
                           self._cols * self._rows, visible, locked, opacity, blend_mode, offset_x, offset_y)
        self._layers.append(l)
        self._active_id = l.id
        return l.to_info()

    def remove_layer(self, layer_id: str) -> bool:
        if len(self._layers) <= 1:
            return False
        idx = next((i for i, l in enumerate(self._layers) if l.id == layer_id), -1)
        if idx < 0:
            return False
        self._layers.pop(idx)
        if self._active_id == layer_id:
            self._active_id = self._layers[max(0, idx - 1)].id
        return True

    def duplicate_layer(self, layer_id: Optional[str] = None, name: Optional[str] = None) -> Optional[CanvasLayerInfo]:
        src = self._find_layer(layer_id)
        if src is None:
            return None
        copy = src.clone()
        copy.id = self._next_id()
        copy.name = name if name is not None else f'{src.name} copy'
        idx = self._layers.index(src)
        self._layers.insert(idx + 1, copy)
        self._active_id = copy.id
        return copy.to_info()

    def move_layer(self, layer_id: str, to_index: int) -> bool:
        frm = next((i for i, l in enumerate(self._layers) if l.id == layer_id), -1)
        if frm < 0:
            return False
        to = max(0, min(len(self._layers) - 1, js_round(to_index)))
        item = self._layers.pop(frm)
        self._layers.insert(to, item)
        return True

    def update_layer(self, layer_id: str, **patch) -> Optional[CanvasLayerInfo]:
        l = self._find_layer(layer_id)
        if l is None:
            return None
        if 'name' in patch and patch['name'] is not None:
            l.name = str(patch['name'])
        if 'visible' in patch:
            l.visible = bool(patch['visible'])
        if 'locked' in patch:
            l.locked = bool(patch['locked'])
        if 'opacity' in patch:
            l.opacity = max(0.0, min(1.0, float(patch['opacity'])))
        if 'blend_mode' in patch or 'blendMode' in patch:
            l.blend_mode = patch.get('blend_mode', patch.get('blendMode'))
        if 'offset_x' in patch or 'offsetX' in patch:
            l.offset_x = js_round(patch.get('offset_x', patch.get('offsetX')))
        if 'offset_y' in patch or 'offsetY' in patch:
            l.offset_y = js_round(patch.get('offset_y', patch.get('offsetY')))
        return l.to_info()

    def set_active_layer(self, layer_id: str) -> bool:
        if not any(l.id == layer_id for l in self._layers):
            return False
        self._active_id = layer_id
        return True

    def merge_down(self, layer_id: Optional[str] = None) -> bool:
        target = self._active_id if layer_id is None else layer_id
        idx = next((i for i, l in enumerate(self._layers) if l.id == target), -1)
        if idx <= 0:
            return False
        top, bot = self._layers[idx], self._layers[idx - 1]
        if bot.locked:
            return False
        alpha = max(0.0, min(1.0, top.opacity))
        if top.visible and alpha > 0:
            ox = top.offset_x - bot.offset_x
            oy = top.offset_y - bot.offset_y
            cols, rows = self._cols, self._rows
            for sy in range(rows):
                dy = sy + oy
                if dy < 0 or dy >= rows:
                    continue
                for sx in range(cols):
                    dx = sx + ox
                    if dx < 0 or dx >= cols:
                        continue
                    si, di = sy * cols + sx, dy * cols + dx
                    ch, fl = top.chars[si], top.flags[si]
                    if ch == '' and (fl & 7) == 0 and top.blend_mode != 'replace':
                        if (fl & 8) and bot.chars[di] == '' and (bot.flags[di] & 7) == 0:
                            bot.flags[di] |= 8
                            bot.alpha[di] = top.alpha[si]
                        continue
                    bot_was_empty = (bot.chars[di] == '' and (bot.flags[di] & 7) == 0)
                    if fl & 4:
                        bot.flags[di] |= 4
                        bot.chars[di] = ''
                    elif ch != '' or top.blend_mode == 'replace':
                        if (bot.flags[di] & 4) and dx > 0:
                            bot.chars[di - 1] = ''
                            bot.flags[di - 1] &= ~4
                        src_has_cont = (sx + 1 < cols) and ((top.flags[si + 1] & 4) != 0)
                        if bot.chars[di] and grapheme_width(bot.chars[di]) == 2 and dx + 1 < cols and (bot.flags[di + 1] & 4) and not src_has_cont:
                            bot.chars[di + 1] = ''
                            bot.flags[di + 1] = 0
                            bot.alpha[di + 1] = 255
                        bot.flags[di] &= ~4
                        bot.chars[di] = ch
                    s3, d3 = si * 3, di * 3
                    cell_a = ((top.alpha[si] / 255.0) if (fl & 8) else 1.0) * alpha
                    if fl & 1:
                        if bot.flags[di] & 1:
                            r, g, b = _blend_rgb(bot.fg[d3], bot.fg[d3 + 1], bot.fg[d3 + 2],
                                                 top.fg[s3], top.fg[s3 + 1], top.fg[s3 + 2], cell_a, top.blend_mode)
                        else:
                            bot.flags[di] |= 1
                            r, g, b = top.fg[s3], top.fg[s3 + 1], top.fg[s3 + 2]
                        bot.fg[d3], bot.fg[d3 + 1], bot.fg[d3 + 2] = r, g, b
                    elif top.blend_mode == 'replace':
                        bot.flags[di] &= ~1
                    if fl & 2:
                        if bot.flags[di] & 2:
                            r, g, b = _blend_rgb(bot.bg[d3], bot.bg[d3 + 1], bot.bg[d3 + 2],
                                                 top.bg[s3], top.bg[s3 + 1], top.bg[s3 + 2], cell_a, top.blend_mode)
                        else:
                            bot.flags[di] |= 2
                            r, g, b = top.bg[s3], top.bg[s3 + 1], top.bg[s3 + 2]
                        bot.bg[d3], bot.bg[d3 + 1], bot.bg[d3 + 2] = r, g, b
                    elif top.blend_mode == 'replace':
                        bot.flags[di] &= ~2
                    if (fl & 8) or alpha < 1.0:
                        src_a = ((top.alpha[si] / 255.0) if (fl & 8) else (0.0 if (ch == '' and (fl & 7) == 0) else 1.0)) * alpha
                        dst_a = 0.0 if bot_was_empty else ((bot.alpha[di] / 255.0) if (bot.flags[di] & 8) else 1.0)
                        next_a = src_a if top.blend_mode == 'replace' else src_a + dst_a * (1.0 - src_a)
                        a8 = max(0, min(255, js_round(next_a * 255.0)))
                        bot.alpha[di] = a8
                        if a8 < 255:
                            bot.flags[di] |= 8
                        else:
                            bot.flags[di] &= ~8
            _sanitize_wide_cont(bot, cols, rows)
        self._layers.pop(idx)
        self._active_id = bot.id
        return True

    def flatten(self) -> CanvasLayerInfo:
        chars, fg, bg, alpha, has_fg, has_bg, wide_cont = self._composite_grid()
        n = self._cols * self._rows
        flat = _InternalLayer(self._next_id(), 'Flattened', n)
        for i in range(n):
            if wide_cont[i]:
                flat.chars[i] = ''
                flat.flags[i] |= 4
            else:
                flat.chars[i] = '' if (chars[i] == self._empty_char and not has_fg[i] and not has_bg[i]) else chars[i]
            c3 = i * 3
            if fg is not None and has_fg[i]:
                flat.flags[i] |= 1
                flat.fg[c3], flat.fg[c3 + 1], flat.fg[c3 + 2] = fg[c3], fg[c3 + 1], fg[c3 + 2]
            if bg is not None and has_bg[i]:
                flat.flags[i] |= 2
                flat.bg[c3], flat.bg[c3 + 1], flat.bg[c3 + 2] = bg[c3], bg[c3 + 1], bg[c3 + 2]
            if alpha is not None and alpha[i] < 255:
                flat.flags[i] |= 8
                flat.alpha[i] = alpha[i]
        self._layers = [flat]
        self._active_id = flat.id
        return flat.to_info()

    # ── Cell read/write ──

    def get_cell(self, x: int, y: int, layer_id: Optional[str] = None) -> CanvasCell:
        l = self._find_layer(layer_id)
        return self._read_cell_raw(l, js_round(x), js_round(y)) if l is not None else CanvasCell('', None, None, 255)

    def get_composite_cell(self, x: int, y: int) -> CanvasCell:
        ix, iy = js_round(x), js_round(y)
        if ix < 0 or ix >= self._cols or iy < 0 or iy >= self._rows:
            return CanvasCell(self._empty_char, None, None, 255)
        chars, fg, bg, alpha, has_fg, has_bg, _ = self._composite_grid()
        i = iy * self._cols + ix
        c3 = i * 3
        return CanvasCell(
            chars[i],
            (fg[c3], fg[c3 + 1], fg[c3 + 2]) if (fg is not None and has_fg[i]) else None,
            (bg[c3], bg[c3 + 1], bg[c3 + 2]) if (bg is not None and has_bg[i]) else None,
            alpha[i] if alpha is not None else 255,
        )

    def set_cell(self, x: int, y: int, ch: str, *, fg: Any = _UNSET, bg: Any = _UNSET, alpha: Optional[float] = None,
                 style: Optional[dict] = None, layer_id: Optional[str] = None) -> 'AsciiCanvas':
        l = self._writable_layer(layer_id)
        if l is None:
            return self
        if style is not None:
            if fg is _UNSET and 'fg' in style:
                fg = style['fg']
            if bg is _UNSET and 'bg' in style:
                bg = style['bg']
            if alpha is None and 'alpha' in style:
                alpha = style['alpha']
        fg_val = _UNSET if fg is _UNSET else _parse_color(fg)
        bg_val = _UNSET if bg is _UNSET else _parse_color(bg)
        cell_alpha = _parse_alpha(alpha)
        self._write_cell_raw(l, js_round(x), js_round(y), ch, fg_val, bg_val, cell_alpha)
        return self

    def erase_cell(self, x: int, y: int, layer_id: Optional[str] = None) -> 'AsciiCanvas':
        l = self._writable_layer(layer_id)
        if l is None:
            return self
        ix, iy = js_round(x), js_round(y)
        if 0 <= ix < self._cols and 0 <= iy < self._rows:
            i = iy * self._cols + ix
            if (l.flags[i] & 4) and ix > 0:
                l.chars[i - 1] = ''
                l.flags[i - 1] = 0
                l.alpha[i - 1] = 255
            if l.chars[i] and grapheme_width(l.chars[i]) == 2 and ix + 1 < self._cols and (l.flags[i + 1] & 4):
                l.chars[i + 1] = ''
                l.flags[i + 1] = 0
                l.alpha[i + 1] = 255
            l.chars[i] = ''
            l.flags[i] = 0
            l.alpha[i] = 255
        return self

    def clear(self, rect: Any = None, layer_id: Optional[str] = None) -> 'AsciiCanvas':
        l = self._writable_layer(layer_id)
        if l is None:
            return self
        n = self._cols * self._rows
        if rect is None:
            l.chars = [''] * n
            l.flags = bytearray(n)
            l.alpha = bytearray(b'\xff' * n)
            return self
        rx, ry, rw, rh = _rect_tuple(rect)
        x0, y0 = max(0, rx), max(0, ry)
        x1, y1 = min(self._cols, rx + rw), min(self._rows, ry + rh)
        for y in range(y0, y1):
            row = y * self._cols
            if x0 < x1 and x0 > 0 and (l.flags[row + x0] & 4):
                l.chars[row + x0 - 1] = ''
                l.flags[row + x0 - 1] = 0
                l.alpha[row + x0 - 1] = 255
            if x0 < x1 and x1 < self._cols and (l.flags[row + x1] & 4):
                l.chars[row + x1] = ''
                l.flags[row + x1] = 0
                l.alpha[row + x1] = 255
            for x in range(x0, x1):
                l.chars[row + x] = ''
                l.flags[row + x] = 0
                l.alpha[row + x] = 255
        return self

    # ── Drawing & editing primitives ──

    def draw_line(self, x0: int, y0: int, x1: int, y1: int, *, char: Optional[str] = None,
                  box_style: Optional[str] = None, fg: Any = _UNSET, bg: Any = _UNSET) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        ix0, iy0, ix1, iy1 = js_round(x0), js_round(y0), js_round(x1), js_round(y1)
        fg_val = _UNSET if fg is _UNSET else _parse_color(fg)
        bg_val = _UNSET if bg is _UNSET else _parse_color(bg)
        points = []
        dx = abs(ix1 - ix0)
        sx = 1 if ix0 < ix1 else -1
        dy = -abs(iy1 - iy0)
        sy = 1 if iy0 < iy1 else -1
        err = dx + dy
        while True:
            points.append((ix0, iy0))
            if ix0 == ix1 and iy0 == iy1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                ix0 += sx
            if e2 <= dx:
                err += dx
                iy0 += sy
        if box_style:
            table = _BOX_JOIN_TABLES[box_style]
            for k, (px, py) in enumerate(points):
                if px < 0 or px >= self._cols or py < 0 or py >= self._rows:
                    continue
                mask = _CHAR_TO_MASK.get(l.chars[py * self._cols + px], 0)
                prev_pt = points[k - 1] if k > 0 else None
                next_pt = points[k + 1] if k + 1 < len(points) else None
                for nb in (prev_pt, next_pt):
                    if nb is None:
                        continue
                    if nb[1] < py:
                        mask |= 1
                    if nb[0] > px:
                        mask |= 2
                    if nb[1] > py:
                        mask |= 4
                    if nb[0] < px:
                        mask |= 8
                if mask == 0:
                    mask = 10 if dx >= -dy else 5
                self._write_cell_raw(l, px, py, table[mask] or table[10], fg_val, bg_val)
            return self
        ch = char if char is not None else ('│' if dx == 0 else '─' if dy == 0 else ('\\' if sx * sy > 0 else '/'))
        for px, py in points:
            self._write_cell_raw(l, px, py, ch, fg_val, bg_val)
        return self

    def draw_rect(self, x: int, y: int, width: int, height: int, *, border: str = 'single',
                  fill: Optional[str] = None, fg: Any = _UNSET, bg: Any = _UNSET,
                  fill_fg: Any = _UNSET, fill_bg: Any = _UNSET, title: Optional[str] = None) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        ix, iy, w, h = js_round(x), js_round(y), js_round(width), js_round(height)
        if w <= 0 or h <= 0:
            return self
        fg_val = _UNSET if fg is _UNSET else _parse_color(fg)
        bg_val = _UNSET if bg is _UNSET else _parse_color(bg)
        ffg_val = fg_val if fill_fg is _UNSET else _parse_color(fill_fg)
        fbg_val = bg_val if fill_bg is _UNSET else _parse_color(fill_bg)

        if fill is not None:
            inset = 0 if border == 'none' else 1
            for py in range(iy + inset, iy + h - inset):
                for px in range(ix + inset, ix + w - inset):
                    self._write_cell_raw(l, px, py, fill, ffg_val, fbg_val)
        if border != 'none':
            b = _BORDERS[border]
            x1, y1 = ix + w - 1, iy + h - 1
            for px in range(ix + 1, x1):
                self._write_cell_raw(l, px, iy, b['h'], fg_val, bg_val)
                if h > 1:
                    self._write_cell_raw(l, px, y1, b['h'], fg_val, bg_val)
            for py in range(iy + 1, y1):
                self._write_cell_raw(l, ix, py, b['v'], fg_val, bg_val)
                if w > 1:
                    self._write_cell_raw(l, x1, py, b['v'], fg_val, bg_val)
            self._write_cell_raw(l, ix, iy, b['tl'], fg_val, bg_val)
            if w > 1:
                self._write_cell_raw(l, x1, iy, b['tr'], fg_val, bg_val)
            if h > 1:
                self._write_cell_raw(l, ix, y1, b['bl'], fg_val, bg_val)
            if w > 1 and h > 1:
                self._write_cell_raw(l, x1, y1, b['br'], fg_val, bg_val)
            if title and w > 4:
                max_title_cols = w - 4
                used = 0
                kept = []
                for g in graphemes(title):
                    gw = max(1, grapheme_width(g))
                    if used + gw > max_title_cols:
                        break
                    kept.append(g)
                    used += gw
                cx = ix + 1
                for g in [' ', *kept, ' ']:
                    self._write_cell_raw(l, cx, iy, g, fg_val, bg_val)
                    cx += max(1, grapheme_width(g))
        return self

    def draw_ellipse(self, cx: int, cy: int, rx: int, ry: int, *, char: str = '•', filled: bool = False,
                     fg: Any = _UNSET, bg: Any = _UNSET) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        icx, icy = js_round(cx), js_round(cy)
        irx, iry = max(0, js_round(rx)), max(0, js_round(ry))
        fg_val = _UNSET if fg is _UNSET else _parse_color(fg)
        bg_val = _UNSET if bg is _UNSET else _parse_color(bg)
        if irx == 0 and iry == 0:
            self._write_cell_raw(l, icx, icy, char, fg_val, bg_val)
            return self
        if filled:
            rx2, ry2 = max(1, irx * irx), max(1, iry * iry)
            for dy in range(-iry, iry + 1):
                for dx in range(-irx, irx + 1):
                    if (dx * dx) / rx2 + (dy * dy) / ry2 <= 1.0 + 1e-6:
                        self._write_cell_raw(l, icx + dx, icy + dy, char, fg_val, bg_val)
            return self
        steps = max(16, math.ceil(2 * math.pi * max(irx, iry) * 2))
        for i in range(steps):
            a = (i / steps) * math.pi * 2
            self._write_cell_raw(l, js_round(icx + math.cos(a) * irx), js_round(icy + math.sin(a) * iry), char, fg_val, bg_val)
        return self

    def draw_text(self, x: int, y: int, text: str, *, max_width: Optional[int] = None, align: str = 'left',
                  transparent_spaces: bool = False, fg: Any = _UNSET, bg: Any = _UNSET) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        ix, iy = js_round(x), js_round(y)
        fg_val = _UNSET if fg is _UNSET else _parse_color(fg)
        bg_val = _UNSET if bg is _UNSET else _parse_color(bg)
        raw_lines = text.split('\n')
        lines = []
        if max_width is not None and max_width > 0:
            mw = math.floor(max_width)
            for raw in raw_lines:
                if text_width(raw) <= mw:
                    lines.append(raw)
                    continue
                cur = ''
                cur_w = 0
                for word in raw.split(' '):
                    ww = text_width(word)
                    if not cur:
                        cur, cur_w = word, ww
                    elif cur_w + 1 + ww <= mw:
                        cur = f'{cur} {word}'
                        cur_w += 1 + ww
                    else:
                        lines.append(cur)
                        cur, cur_w = word, ww
                if cur:
                    lines.append(cur)
        else:
            lines.extend(raw_lines)
        box_w = math.floor(max_width) if (max_width is not None and max_width > 0) else max((text_width(ln) for ln in lines), default=0)
        for r, ln in enumerate(lines):
            glyphs = graphemes(ln)
            line_w = text_width(ln)
            if align == 'right':
                pad = max(0, box_w - line_w)
            elif align == 'center':
                pad = max(0, (box_w - line_w) // 2)
            else:
                pad = 0
            col = ix + pad
            for g in glyphs:
                gw = max(1, grapheme_width(g))
                if transparent_spaces and g == ' ':
                    col += gw
                    continue
                if gw == 2 and col + 1 >= self._cols:
                    break
                self._write_cell_raw(l, col, iy + r, g, fg_val, bg_val)
                col += gw
        return self

    def flood_fill(self, x: int, y: int, ch: str, *, fg: Any = _UNSET, bg: Any = _UNSET, style: Optional[dict] = None) -> int:
        l = self._writable_layer()
        if l is None:
            return 0
        sx, sy = js_round(x), js_round(y)
        if sx < 0 or sx >= self._cols or sy < 0 or sy >= self._rows:
            return 0
        if style is not None:
            if fg is _UNSET and 'fg' in style:
                fg = style['fg']
            if bg is _UNSET and 'bg' in style:
                bg = style['bg']
        fg_val = _UNSET if fg is _UNSET else _parse_color(fg)
        bg_val = _UNSET if bg is _UNSET else _parse_color(bg)
        cols, rows = self._cols, self._rows
        si = sy * cols + sx
        target_ch = l.chars[si]
        target_flag = l.flags[si]
        t_r, t_g, t_b = l.fg[si * 3], l.fg[si * 3 + 1], l.fg[si * 3 + 2]

        def same_target(idx: int) -> bool:
            if l.chars[idx] != target_ch:
                return False
            if (l.flags[idx] & 1) != (target_flag & 1):
                return False
            if target_flag & 1:
                c3 = idx * 3
                if l.fg[c3] != t_r or l.fg[c3 + 1] != t_g or l.fg[c3 + 2] != t_b:
                    return False
            return True

        same_char = target_ch == ch
        same_fg = (
            fg_val is _UNSET
            or (fg_val is None and not (target_flag & 1))
            or (fg_val is not None and bool(target_flag & 1) and fg_val[0] == t_r and fg_val[1] == t_g and fg_val[2] == t_b)
        )
        if same_char and same_fg and bg_val is _UNSET:
            return 0

        visited = bytearray(cols * rows)
        stack = [si]
        visited[si] = 1
        filled = 0
        while stack:
            idx = stack.pop()
            px, py = idx % cols, idx // cols
            self._write_cell_raw(l, px, py, ch, fg_val, bg_val)
            filled += 1
            if px > 0 and not visited[idx - 1] and same_target(idx - 1):
                visited[idx - 1] = 1
                stack.append(idx - 1)
            if px + 1 < cols and not visited[idx + 1] and same_target(idx + 1):
                visited[idx + 1] = 1
                stack.append(idx + 1)
            if py > 0 and not visited[idx - cols] and same_target(idx - cols):
                visited[idx - cols] = 1
                stack.append(idx - cols)
            if py + 1 < rows and not visited[idx + cols] and same_target(idx + cols):
                visited[idx + cols] = 1
                stack.append(idx + cols)
        return filled

    def blit(self, source: Union[AsciiGrid, 'AsciiCanvas', str], dx: int = 0, dy: int = 0, *,
             transparent_spaces: bool = True, fg: Any = _UNSET, bg: Any = _UNSET) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        ix, iy = js_round(dx), js_round(dy)
        fg_override = _UNSET if fg is _UNSET else _parse_color(fg)
        bg_override = _UNSET if bg is _UNSET else _parse_color(bg)

        if isinstance(source, str):
            for r, ln in enumerate(source.split('\n')):
                col = ix
                for g in graphemes(ln):
                    gw = max(1, grapheme_width(g))
                    if transparent_spaces and g == ' ':
                        col += gw
                        continue
                    self._write_cell_raw(l, col, iy + r, g, fg_override, bg_override)
                    col += gw
            return self

        grid = source.to_grid() if isinstance(source, AsciiCanvas) else source
        src_alpha = getattr(grid, 'alpha', None)
        for r in range(grid.rows):
            ln = grid.lines[r] if r < len(grid.lines) else ''
            glyphs = graphemes(ln)
            wide_step = len(glyphs) < grid.columns
            col = 0
            for ch in glyphs:
                if col >= grid.columns:
                    break
                step = max(1, grapheme_width(ch)) if wide_step else 1
                cell_idx = r * grid.columns + col
                cell_alpha = src_alpha[cell_idx] if src_alpha is not None else 255
                if cell_alpha == 0 and bg_override is _UNSET:
                    tx, ty = ix + col, iy + r
                    if 0 <= tx < self._cols and 0 <= ty < self._rows:
                        di = ty * self._cols + tx
                        if not transparent_spaces or (l.chars[di] == '' and (l.flags[di] & 7) == 0):
                            if (l.flags[di] & 4) and tx > 0:
                                l.chars[di - 1] = ''
                                l.flags[di - 1] &= ~4
                            if l.chars[di] and grapheme_width(l.chars[di]) == 2 and tx + 1 < self._cols and (l.flags[di + 1] & 4):
                                l.chars[di + 1] = ''
                                l.flags[di + 1] = 0
                                l.alpha[di + 1] = 255
                            l.chars[di] = ''
                            l.flags[di] = 8
                            l.alpha[di] = 0
                elif not transparent_spaces or ch != ' ' or cell_alpha < 255:
                    idx3 = cell_idx * 3
                    cell_fg = (
                        fg_override if fg_override is not _UNSET
                        else (grid.colors[idx3], grid.colors[idx3 + 1], grid.colors[idx3 + 2]) if grid.colors is not None else _UNSET
                    )
                    cell_bg = (
                        bg_override if bg_override is not _UNSET
                        else (grid.backgrounds[idx3], grid.backgrounds[idx3 + 1], grid.backgrounds[idx3 + 2])
                        if (getattr(grid, 'backgrounds', None) is not None and cell_alpha == 255)
                        else (None if not transparent_spaces else _UNSET)
                    )
                    self._write_cell_raw(l, ix + col, iy + r, ch, cell_fg, cell_bg, cell_alpha, occupy_wide=wide_step)
                col += step
        return self

    # ── Regions & transforms ──

    def copy_region(self, x: int, y: int, width: int, height: int, composite: bool = False) -> CanvasRegion:
        ix, iy = js_round(x), js_round(y)
        w, h = max(0, js_round(width)), max(0, js_round(height))
        cells = []
        l = None if composite else self._find_layer()
        comp = self._composite_grid() if composite else None
        for r in range(h):
            for c in range(w):
                px, py = ix + c, iy + r
                if composite and comp is not None:
                    chars, fg, bg, alpha, has_fg, has_bg, _ = comp
                    if px < 0 or px >= self._cols or py < 0 or py >= self._rows:
                        cells.append(CanvasCell('', None, None, 255))
                    else:
                        i = py * self._cols + px
                        c3 = i * 3
                        cells.append(CanvasCell(
                            chars[i],
                            (fg[c3], fg[c3 + 1], fg[c3 + 2]) if (fg is not None and has_fg[i]) else None,
                            (bg[c3], bg[c3 + 1], bg[c3 + 2]) if (bg is not None and has_bg[i]) else None,
                            alpha[i] if alpha is not None else 255,
                        ))
                else:
                    cells.append(self._read_cell_raw(l, px, py) if l is not None else CanvasCell('', None, None, 255))
        return CanvasRegion(w, h, cells)

    def paste_region(self, region: CanvasRegion, dx: int, dy: int, *, transparent_spaces: bool = True,
                     fg: Any = _UNSET, bg: Any = _UNSET) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        ix, iy = js_round(dx), js_round(dy)
        fg_o = _UNSET if fg is _UNSET else _parse_color(fg)
        bg_o = _UNSET if bg is _UNSET else _parse_color(bg)
        for r in range(region.height):
            c = 0
            while c < region.width:
                cell = region.cells[r * region.width + c]
                cell_alpha = cell.alpha
                is_wide_with_cont = (
                    bool(cell.ch)
                    and grapheme_width(cell.ch) == 2
                    and c + 1 < region.width
                    and region.cells[r * region.width + c + 1].ch == ''
                )
                if transparent_spaces and cell.ch in ('', ' ') and (cell_alpha == 0 or (cell_alpha == 255 and cell.bg is None)):
                    c += 1
                    continue
                if cell.ch == '' and cell_alpha == 0 and bg_o is _UNSET and cell.bg is None:
                    self._write_cell_raw(l, ix + c, iy + r, '', None, None, 0, occupy_wide=False)
                else:
                    occupy_wide = is_wide_with_cont or not (
                        bool(cell.ch)
                        and grapheme_width(cell.ch) == 2
                        and c + 1 < region.width
                        and region.cells[r * region.width + c + 1].ch != ''
                    )
                    self._write_cell_raw(
                        l, ix + c, iy + r, cell.ch,
                        fg_o if fg_o is not _UNSET else cell.fg,
                        bg_o if bg_o is not _UNSET else cell.bg,
                        cell_alpha,
                        occupy_wide=occupy_wide,
                    )
                c += 2 if is_wide_with_cont else 1
        return self

    def flip_horizontal(self, rect: Any = None) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        if rect is not None:
            rx, ry, rw, rh = _rect_tuple(rect)
            x0, y0, x1, y1 = max(0, rx), max(0, ry), min(self._cols, rx + rw), min(self._rows, ry + rh)
        else:
            x0, y0, x1, y1 = 0, 0, self._cols, self._rows
        if x1 - x0 <= 1 or y1 <= y0:
            return self
        cols = self._cols
        for y in range(y0, y1):
            row = y * cols
            if x0 > 0 and (l.flags[row + x0] & 4):
                l.chars[row + x0 - 1] = ''
                l.flags[row + x0 - 1] = 0
                l.alpha[row + x0 - 1] = 255
                l.chars[row + x0] = ''
                l.flags[row + x0] = 0
                l.alpha[row + x0] = 255
            if x1 < cols and (l.flags[row + x1] & 4):
                l.chars[row + x1] = ''
                l.flags[row + x1] = 0
                l.alpha[row + x1] = 255
            units = []
            x = x0
            while x < x1:
                i = row + x
                if x + 1 < x1 and (l.flags[i + 1] & 4):
                    units.append((
                        (l.chars[i], l.flags[i], l.fg[i * 3:i * 3 + 3], l.bg[i * 3:i * 3 + 3], l.alpha[i]),
                        (l.chars[i + 1], l.flags[i + 1], l.fg[(i + 1) * 3:(i + 1) * 3 + 3], l.bg[(i + 1) * 3:(i + 1) * 3 + 3], l.alpha[i + 1]),
                    ))
                    x += 2
                else:
                    units.append(((l.chars[i], l.flags[i], l.fg[i * 3:i * 3 + 3], l.bg[i * 3:i * 3 + 3], l.alpha[i]),))
                    x += 1
            units.reverse()
            x = x0
            for unit in units:
                for ch, fl, fg3, bg3, al in unit:
                    di = row + x
                    l.chars[di] = ch
                    l.flags[di] = fl
                    l.fg[di * 3:di * 3 + 3] = fg3
                    l.bg[di * 3:di * 3 + 3] = bg3
                    l.alpha[di] = al
                    x += 1
        return self

    def flip_vertical(self, rect: Any = None) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        if rect is not None:
            rx, ry, rw, rh = _rect_tuple(rect)
            x0, y0, x1, y1 = max(0, rx), max(0, ry), min(self._cols, rx + rw), min(self._rows, ry + rh)
        else:
            x0, y0, x1, y1 = 0, 0, self._cols, self._rows
        if x1 <= x0 or y1 - y0 <= 1:
            return self
        cols = self._cols
        if x0 > 0 or x1 < cols:
            for y in range(y0, y1):
                row = y * cols
                if x0 > 0 and (l.flags[row + x0] & 4):
                    l.chars[row + x0 - 1] = ''
                    l.flags[row + x0 - 1] = 0
                    l.alpha[row + x0 - 1] = 255
                    l.chars[row + x0] = ''
                    l.flags[row + x0] = 0
                    l.alpha[row + x0] = 255
                if x1 < cols and (l.flags[row + x1] & 4):
                    l.chars[row + x1] = ''
                    l.flags[row + x1] = 0
                    l.alpha[row + x1] = 255
        half = (y1 - y0) // 2
        for y in range(half):
            row_a = (y0 + y) * cols
            row_b = (y1 - 1 - y) * cols
            for x in range(x0, x1):
                ia, ib = row_a + x, row_b + x
                l.chars[ia], l.chars[ib] = l.chars[ib], l.chars[ia]
                l.flags[ia], l.flags[ib] = l.flags[ib], l.flags[ia]
                l.alpha[ia], l.alpha[ib] = l.alpha[ib], l.alpha[ia]
                fg_a = l.fg[ia * 3:ia * 3 + 3]
                l.fg[ia * 3:ia * 3 + 3] = l.fg[ib * 3:ib * 3 + 3]
                l.fg[ib * 3:ib * 3 + 3] = fg_a
                bg_a = l.bg[ia * 3:ia * 3 + 3]
                l.bg[ia * 3:ia * 3 + 3] = l.bg[ib * 3:ib * 3 + 3]
                l.bg[ib * 3:ib * 3 + 3] = bg_a
        return self

    def rotate90(self) -> 'AsciiCanvas':
        cols, rows = self._cols, self._rows
        new_cols, new_rows = rows, cols
        new_layers = []
        for old in self._layers:
            nxt = _InternalLayer(old.id, old.name, new_cols * new_rows, old.visible, old.locked, old.opacity, old.blend_mode, old.offset_x, old.offset_y)
            for y in range(rows):
                for x in range(cols):
                    si = y * cols + x
                    # Horizontal wide-char continuation cells are invalid after 90-degree rotation.
                    if old.flags[si] & 4:
                        continue
                    nx, ny = rows - 1 - y, x
                    di = ny * new_cols + nx
                    nxt.chars[di] = old.chars[si]
                    nxt.flags[di] = old.flags[si] & ~4
                    nxt.alpha[di] = old.alpha[si]
                    nxt.fg[di * 3:di * 3 + 3] = old.fg[si * 3:si * 3 + 3]
                    nxt.bg[di * 3:di * 3 + 3] = old.bg[si * 3:si * 3 + 3]
            new_layers.append(nxt)
        self._layers = new_layers
        self._cols, self._rows = new_cols, new_rows
        return self

    def shift(self, dx: int, dy: int, wrap: bool = False) -> 'AsciiCanvas':
        l = self._writable_layer()
        if l is None:
            return self
        sx, sy = js_round(dx), js_round(dy)
        if sx == 0 and sy == 0:
            return self
        copy = l.clone()
        cols, rows = self._cols, self._rows
        l.chars = [''] * (cols * rows)
        l.flags = bytearray(cols * rows)
        l.alpha = bytearray(b'\xff' * (cols * rows))
        for y in range(rows):
            for x in range(cols):
                tx = (x + sx) % cols if wrap else x + sx
                ty = (y + sy) % rows if wrap else y + sy
                if tx < 0 or tx >= cols or ty < 0 or ty >= rows:
                    continue
                si, di = y * cols + x, ty * cols + tx
                l.chars[di] = copy.chars[si]
                l.flags[di] = copy.flags[si]
                l.alpha[di] = copy.alpha[si]
                l.fg[di * 3:di * 3 + 3] = copy.fg[si * 3:si * 3 + 3]
                l.bg[di * 3:di * 3 + 3] = copy.bg[si * 3:si * 3 + 3]
        _sanitize_wide_cont(l, cols, rows)
        return self

    def resize(self, columns: int, rows: int) -> 'AsciiCanvas':
        nc, nr = max(1, js_round(columns)), max(1, js_round(rows))
        if nc == self._cols and nr == self._rows:
            return self
        min_c, min_r = min(self._cols, nc), min(self._rows, nr)
        new_layers = []
        for old in self._layers:
            nxt = _InternalLayer(old.id, old.name, nc * nr, old.visible, old.locked, old.opacity, old.blend_mode, old.offset_x, old.offset_y)
            for y in range(min_r):
                for x in range(min_c):
                    si, di = y * self._cols + x, y * nc + x
                    nxt.chars[di] = old.chars[si]
                    nxt.flags[di] = old.flags[si]
                    nxt.alpha[di] = old.alpha[si]
                    nxt.fg[di * 3:di * 3 + 3] = old.fg[si * 3:si * 3 + 3]
                    nxt.bg[di * 3:di * 3 + 3] = old.bg[si * 3:si * 3 + 3]
            _sanitize_wide_cont(nxt, nc, nr)
            new_layers.append(nxt)
        self._layers = new_layers
        self._cols, self._rows = nc, nr
        return self

    def crop(self, x: int, y: int, width: int, height: int) -> 'AsciiCanvas':
        ix, iy = max(0, js_round(x)), max(0, js_round(y))
        nc = max(1, min(self._cols - ix, js_round(width)))
        nr = max(1, min(self._rows - iy, js_round(height)))
        new_layers = []
        for old in self._layers:
            nxt = _InternalLayer(old.id, old.name, nc * nr, old.visible, old.locked, old.opacity, old.blend_mode, old.offset_x, old.offset_y)
            for r in range(nr):
                for c in range(nc):
                    si, di = (iy + r) * self._cols + (ix + c), r * nc + c
                    nxt.chars[di] = old.chars[si]
                    nxt.flags[di] = old.flags[si]
                    nxt.alpha[di] = old.alpha[si]
                    nxt.fg[di * 3:di * 3 + 3] = old.fg[si * 3:si * 3 + 3]
                    nxt.bg[di * 3:di * 3 + 3] = old.bg[si * 3:si * 3 + 3]
            _sanitize_wide_cont(nxt, nc, nr)
            new_layers.append(nxt)
        self._layers = new_layers
        self._cols, self._rows = nc, nr
        return self

    def clone(self) -> 'AsciiCanvas':
        return deserialize_ascii_canvas(self.serialize())

    # ── History ──

    def checkpoint(self) -> 'AsciiCanvas':
        if self._max_history == 0:
            return self
        self._undo_stack.append(self._take_snapshot())
        if len(self._undo_stack) > self._max_history:
            self._undo_stack.pop(0)
        self._redo_stack.clear()
        return self

    def undo(self) -> bool:
        if not self._undo_stack:
            return False
        snap = self._undo_stack.pop()
        self._redo_stack.append(self._take_snapshot())
        self._restore_snapshot(snap)
        return True

    def redo(self) -> bool:
        if not self._redo_stack:
            return False
        snap = self._redo_stack.pop()
        self._undo_stack.append(self._take_snapshot())
        self._restore_snapshot(snap)
        return True

    def clear_history(self) -> 'AsciiCanvas':
        self._undo_stack.clear()
        self._redo_stack.clear()
        return self

    # ── Export & serialization ──

    def to_grid(self) -> AsciiGrid:
        chars, fg, bg, alpha, _, _, wide_cont = self._composite_grid()
        cols, rows = self._cols, self._rows
        lines = []
        for r in range(rows):
            off = r * cols
            lines.append(''.join(chars[off + c] for c in range(cols) if not wide_cont[off + c]))
        return AsciiGrid(cols, rows, lines, fg, self._background, self._cell_aspect, bg, alpha)

    def to_text(self) -> str:
        return grid_to_text(self.to_grid())

    def to_ansi(self, **options) -> str:
        return grid_to_ansi(self.to_grid(), **options)

    def to_svg(self, **options) -> str:
        return grid_to_svg(self.to_grid(), **options)

    def to_html(self, **options) -> str:
        return grid_to_html(self.to_grid(), **options)

    def serialize(self) -> dict:
        layers_out = []
        cols = self._cols
        n = cols * self._rows
        for l in self._layers:
            cells = []
            for i in range(n):
                ch, fl = l.chars[i], l.flags[i]
                # Skip wide-char trailing continuation cells; deserialize reconstructs them from the leading cell.
                if (fl & 4) and ch == '':
                    continue
                if ch == '' and fl == 0:
                    continue
                entry: dict = {'i': i, 'ch': ch}
                if fl & 1:
                    entry['fg'] = [l.fg[i * 3], l.fg[i * 3 + 1], l.fg[i * 3 + 2]]
                if fl & 2:
                    entry['bg'] = [l.bg[i * 3], l.bg[i * 3 + 1], l.bg[i * 3 + 2]]
                if (fl & 8) and l.alpha[i] < 255:
                    entry['a'] = l.alpha[i]
                if ch and grapheme_width(ch) == 2 and (i % cols) + 1 < cols and not (l.flags[i + 1] & 4):
                    entry['p'] = 1
                cells.append(entry)
            layers_out.append({
                'id': l.id,
                'name': l.name,
                'visible': l.visible,
                'locked': l.locked,
                'opacity': l.opacity,
                'blendMode': l.blend_mode,
                'offsetX': l.offset_x,
                'offsetY': l.offset_y,
                'cells': cells,
            })
        return {
            'version': 1,
            'columns': self._cols,
            'rows': self._rows,
            'background': self._background,
            'cellAspect': self._cell_aspect,
            'emptyChar': self._empty_char,
            'activeLayerId': self._active_id,
            'layers': layers_out,
        }


def create_ascii_canvas(columns: int, rows: int, *, background: str = 'dark', cell_aspect: float = 2.0,
                        empty_char: str = ' ', max_history: int = 100) -> AsciiCanvas:
    """Creates a mutable multi-layer `AsciiCanvas`."""
    return AsciiCanvas(columns, rows, background=background, cell_aspect=cell_aspect, empty_char=empty_char, max_history=max_history)


def canvas_from_grid(grid: AsciiGrid, *, background: Optional[str] = None, cell_aspect: Optional[float] = None,
                     empty_char: str = ' ', max_history: int = 100) -> AsciiCanvas:
    """Creates an editable `AsciiCanvas` initialized from an existing `AsciiGrid`."""
    canvas = create_ascii_canvas(
        grid.columns,
        grid.rows,
        background=grid.background if background is None else background,
        cell_aspect=(grid.cell_aspect if grid.cell_aspect is not None else 2.0) if cell_aspect is None else cell_aspect,
        empty_char=empty_char,
        max_history=max_history,
    )
    canvas.blit(grid, 0, 0, transparent_spaces=False)
    return canvas


def canvas_from_text(text: str, *, background: str = 'dark', cell_aspect: float = 2.0,
                     empty_char: str = ' ', max_history: int = 100) -> AsciiCanvas:
    """Creates an editable `AsciiCanvas` from multiline ASCII/Unicode text."""
    lines = text.split('\n')
    rows = max(1, len(lines))
    cols = max(1, *(text_width(ln) for ln in lines))
    canvas = create_ascii_canvas(cols, rows, background=background, cell_aspect=cell_aspect, empty_char=empty_char, max_history=max_history)
    canvas.blit(text, 0, 0, transparent_spaces=False)
    return canvas


def deserialize_ascii_canvas(data: Union[dict, str]) -> AsciiCanvas:
    """Restores an `AsciiCanvas` from a dict or JSON string produced by `canvas.serialize()`."""
    obj = json.loads(data) if isinstance(data, str) else data
    canvas = create_ascii_canvas(
        obj['columns'],
        obj['rows'],
        background=obj.get('background', 'dark'),
        cell_aspect=obj.get('cellAspect', obj.get('cell_aspect', 2.0)),
        empty_char=obj.get('emptyChar', obj.get('empty_char', ' ')),
    )
    # Give the placeholder default layer a sentinel ID so restored layers keep their exact original IDs (e.g. 'layer-1').
    sentinel_id = '__deserialize_placeholder__'
    canvas._layers[0].id = sentinel_id
    canvas._active_id = sentinel_id
    canvas._seq = 1
    added = 0
    max_seq = 0
    cols = canvas.columns
    for spec in obj.get('layers', []):
        spec_id = spec.get('id')
        if isinstance(spec_id, str):
            m = re.fullmatch(r'layer-(\d+)', spec_id)
            if m:
                max_seq = max(max_seq, int(m.group(1)))
        info = canvas.add_layer(
            id=spec_id,
            name=spec.get('name'),
            visible=spec.get('visible', True),
            locked=False,
            opacity=spec.get('opacity', 1.0),
            blend_mode=spec.get('blendMode', spec.get('blend_mode', 'normal')),
            offset_x=spec.get('offsetX', spec.get('offset_x', 0)),
            offset_y=spec.get('offsetY', spec.get('offset_y', 0)),
        )
        layer_obj = canvas._find_layer(info.id)
        spec_cells = spec.get('cells', [])
        cell_by_idx = {c['i']: c for c in spec_cells}
        for cell in spec_cells:
            idx = cell['i']
            x, y = idx % cols, idx // cols
            ch = cell['ch']
            # Skip legacy serialized wide-char continuation cells so older JSON payloads never erase wide glyphs.
            if ch == '' and layer_obj is not None and 0 <= idx < len(layer_obj.flags) and (layer_obj.flags[idx] & 4):
                continue
            nxt_cell = cell_by_idx.get(idx + 1) if (x + 1 < cols) else None
            occupy_wide = not (cell.get('p') == 1 or cell.get('w') == 1 or (nxt_cell is not None and nxt_cell.get('ch', '') != ''))
            cell_fg = _parse_color(cell.get('fg')) if cell.get('fg') is not None else None
            cell_bg = _parse_color(cell.get('bg')) if cell.get('bg') is not None else None
            cell_a = cell['a'] if ('a' in cell and cell['a'] is not None) else 255
            if layer_obj is not None:
                canvas._write_cell_raw(layer_obj, x, y, ch, cell_fg, cell_bg, cell_a, occupy_wide=occupy_wide)
        if spec.get('locked'):
            canvas.update_layer(info.id, locked=True)
        added += 1
    if added > 0:
        canvas.remove_layer(sentinel_id)
        canvas._seq = max(canvas._seq, max_seq + 1)
    else:
        canvas._layers[0].id = 'layer-1'
        canvas._active_id = 'layer-1'
        canvas._seq = 2
    active = obj.get('activeLayerId', obj.get('active_layer_id'))
    if active:
        canvas.set_active_layer(active)
    return canvas


_PLAIN_ASCII_LINE = re.compile(r'^[\x20-\x7e]*$')


def _line_to_columns(line: str, cols: int) -> List[str]:
    """Expands a grid line into `cols` column-aligned cell strings (double-width CJK/emoji place '' in trailing col)."""
    out = [' '] * cols
    if _PLAIN_ASCII_LINE.match(line):
        n = min(cols, len(line))
        for i in range(n):
            out[i] = line[i]
        return out
    glyphs = graphemes(line)
    wide_step = len(glyphs) < cols
    col = 0
    for g in glyphs:
        if col >= cols:
            break
        step = max(1, grapheme_width(g)) if wide_step else 1
        out[col] = g
        if step == 2 and col + 1 < cols:
            out[col + 1] = ''
        col += step
    return out


def diff_ascii_grids(prev: Optional[AsciiGrid], next_grid: AsciiGrid) -> AsciiGridDiff:
    """Computes the minimal list of changed cells between two `AsciiGrid` frames —
    properly aligns double-width CJK/emoji graphemes and tracks `alpha` coverage changes."""
    cols, rows = next_grid.columns, next_grid.rows
    patches: List[AsciiCellPatch] = []
    same_size = prev is not None and prev.columns == cols and prev.rows == rows
    p_cols = prev.colors if same_size else None
    n_cols = next_grid.colors
    p_bg = getattr(prev, 'backgrounds', None) if same_size else None
    n_bg = getattr(next_grid, 'backgrounds', None)
    p_alpha = getattr(prev, 'alpha', None) if same_size else None
    n_alpha = getattr(next_grid, 'alpha', None)
    emit_alpha = (p_alpha is not None) or (n_alpha is not None)

    for y in range(rows):
        p_cells = _line_to_columns(prev.lines[y] if y < len(prev.lines) else '', cols) if same_size else None
        n_cells = _line_to_columns(next_grid.lines[y] if y < len(next_grid.lines) else '', cols)
        for x in range(cols):
            ch = n_cells[x]
            cell_idx = y * cols + x
            idx3 = cell_idx * 3
            pa = p_alpha[cell_idx] if p_alpha is not None else 255
            na = n_alpha[cell_idx] if n_alpha is not None else 255
            p_has_fg = (p_cols is not None) and pa > 0
            n_has_fg = (n_cols is not None) and na > 0
            p_has_bg = (p_bg is not None) and pa == 255
            n_has_bg = (n_bg is not None) and na == 255
            ch_changed = p_cells is None or p_cells[x] != ch
            fg_changed = (p_has_fg != n_has_fg) or (
                p_has_fg and n_has_fg and (
                    p_cols[idx3] != n_cols[idx3] or p_cols[idx3 + 1] != n_cols[idx3 + 1] or p_cols[idx3 + 2] != n_cols[idx3 + 2]
                )
            )
            bg_changed = (p_has_bg != n_has_bg) or (
                p_has_bg and n_has_bg and (
                    p_bg[idx3] != n_bg[idx3] or p_bg[idx3 + 1] != n_bg[idx3 + 1] or p_bg[idx3 + 2] != n_bg[idx3 + 2]
                )
            )
            alpha_changed = same_size and pa != na
            if ch_changed or fg_changed or bg_changed or alpha_changed:
                patches.append(AsciiCellPatch(
                    x=x,
                    y=y,
                    ch=ch,
                    fg=(n_cols[idx3], n_cols[idx3 + 1], n_cols[idx3 + 2]) if n_has_fg else None,
                    bg=(n_bg[idx3], n_bg[idx3 + 1], n_bg[idx3 + 2]) if n_has_bg else None,
                    alpha=na if emit_alpha else None,
                ))
    return AsciiGridDiff(cols, rows, patches, len(patches))


class AsciiTimeline:
    """Multi-frame ASCII animation timeline exporting directly to animated SVG, `AsciiGrid` list, or JSON."""

    def __init__(self, columns: int, rows: int, *, fps: int = 12, **canvas_options):
        self._cols = max(1, js_round(columns))
        self._rows = max(1, js_round(rows))
        self._fps = max(1, min(120, js_round(fps)))
        self._default_duration = js_round(1000 / self._fps)
        self._options = canvas_options
        self._seq = 1
        self._frames: List[AsciiTimelineFrame] = [self._make_frame()]
        self._cursor = 0

    def _make_frame(self, canvas: Optional[AsciiCanvas] = None, duration_ms: Optional[int] = None) -> AsciiTimelineFrame:
        fid = f'frame-{self._seq}'
        self._seq += 1
        return AsciiTimelineFrame(
            id=fid,
            canvas=canvas if canvas is not None else create_ascii_canvas(self._cols, self._rows, **self._options),
            duration_ms=max(16, js_round(self._default_duration if duration_ms is None else duration_ms)),
        )

    @property
    def columns(self) -> int:
        return self._cols

    @property
    def rows(self) -> int:
        return self._rows

    @property
    def fps(self) -> int:
        return self._fps

    @property
    def length(self) -> int:
        return len(self._frames)

    def __len__(self) -> int:
        return len(self._frames)

    @property
    def index(self) -> int:
        return self._cursor

    @property
    def current(self) -> AsciiTimelineFrame:
        return self._frames[self._cursor]

    @property
    def frames(self) -> Sequence[AsciiTimelineFrame]:
        return tuple(self._frames)

    def seek(self, index: int) -> AsciiTimelineFrame:
        self._cursor = max(0, min(len(self._frames) - 1, js_round(index)))
        return self._frames[self._cursor]

    def add_frame(self, canvas: Optional[AsciiCanvas] = None, duration_ms: Optional[int] = None) -> AsciiTimelineFrame:
        f = self._make_frame(canvas, duration_ms)
        self._frames.insert(self._cursor + 1, f)
        self._cursor += 1
        return f

    def duplicate_frame(self, index: Optional[int] = None) -> AsciiTimelineFrame:
        at = self._cursor if index is None else max(0, min(len(self._frames) - 1, js_round(index)))
        src = self._frames[at]
        f = self._make_frame(src.canvas.clone(), src.duration_ms)
        self._frames.insert(at + 1, f)
        self._cursor = at + 1
        return f

    def remove_frame(self, index: int) -> bool:
        if len(self._frames) <= 1:
            return False
        at = max(0, min(len(self._frames) - 1, js_round(index)))
        self._frames.pop(at)
        self._cursor = min(self._cursor, len(self._frames) - 1)
        return True

    def move_frame(self, frm: int, to: int) -> bool:
        f, t = js_round(frm), js_round(to)
        if f < 0 or f >= len(self._frames) or t < 0 or t >= len(self._frames):
            return False
        item = self._frames.pop(f)
        self._frames.insert(t, item)
        self._cursor = t
        return True

    def set_duration(self, index: int, duration_ms: int) -> None:
        idx = js_round(index)
        if 0 <= idx < len(self._frames):
            self._frames[idx].duration_ms = max(16, js_round(duration_ms))

    def onion_skin(self, steps: int = 1) -> List[AsciiGrid]:
        start = max(0, self._cursor - max(1, js_round(steps)))
        return [self._frames[i].canvas.to_grid() for i in range(start, self._cursor)]

    def to_grids(self) -> List[AsciiGrid]:
        return [f.canvas.to_grid() for f in self._frames]

    def to_animated_svg(self, **svg_options) -> str:
        delays = [f.duration_ms for f in self._frames]
        opts = {'delays': delays, **svg_options}
        return grids_to_animated_svg([f.canvas.to_grid() for f in self._frames], **opts)

    def serialize(self) -> dict:
        return {
            'version': 1,
            'columns': self._cols,
            'rows': self._rows,
            'fps': self._fps,
            'frames': [{'id': f.id, 'durationMs': f.duration_ms, 'canvas': f.canvas.serialize()} for f in self._frames],
        }


def create_ascii_timeline(columns: int, rows: int, *, fps: int = 12, **options) -> AsciiTimeline:
    """Creates a multi-frame `AsciiTimeline`."""
    return AsciiTimeline(columns, rows, fps=fps, **options)


def deserialize_ascii_timeline(raw: Union[dict, str]) -> AsciiTimeline:
    """Restores an `AsciiTimeline` from a dict or JSON string produced by `timeline.serialize()`."""
    obj = json.loads(raw) if isinstance(raw, str) else raw
    if not isinstance(obj, dict):
        raise ValueError('deserialize_ascii_timeline expects a dict or JSON string')
    columns = obj.get('columns')
    rows = obj.get('rows')
    if not isinstance(columns, (int, float)) or not isinstance(rows, (int, float)):
        raise ValueError('Serialized timeline missing valid columns/rows')
    fps = obj.get('fps', 12)
    frames_raw = obj.get('frames', [])
    canvas_opts: dict = {}
    if isinstance(frames_raw, list) and frames_raw:
        first_canvas = frames_raw[0].get('canvas') if isinstance(frames_raw[0], dict) else None
        if isinstance(first_canvas, dict):
            if 'background' in first_canvas:
                canvas_opts['background'] = first_canvas['background']
            if 'cellAspect' in first_canvas or 'cell_aspect' in first_canvas:
                canvas_opts['cell_aspect'] = first_canvas.get('cellAspect', first_canvas.get('cell_aspect'))
            if 'emptyChar' in first_canvas or 'empty_char' in first_canvas:
                canvas_opts['empty_char'] = first_canvas.get('emptyChar', first_canvas.get('empty_char'))

    tl = AsciiTimeline(columns, rows, fps=fps, **canvas_opts)
    if not isinstance(frames_raw, list) or not frames_raw:
        return tl

    restored: List[AsciiTimelineFrame] = []
    max_seq = 0
    for idx, entry in enumerate(frames_raw):
        if not isinstance(entry, dict) or 'canvas' not in entry:
            raise ValueError(f'Invalid serialized timeline frame at index {idx}')
        fid = str(entry.get('id') or f'frame-{idx + 1}')
        m = re.fullmatch(r'frame-(\d+)', fid)
        if m:
            max_seq = max(max_seq, int(m.group(1)))
        dur = entry.get('durationMs', entry.get('duration_ms', tl._default_duration))
        canvas = deserialize_ascii_canvas(entry['canvas'])
        restored.append(AsciiTimelineFrame(
            id=fid,
            canvas=canvas,
            duration_ms=max(16, js_round(float(dur))),
        ))

    tl._frames = restored
    tl._seq = max(len(restored), max_seq) + 1
    cursor = obj.get('index', 0)
    tl._cursor = max(0, min(len(restored) - 1, js_round(cursor))) if isinstance(cursor, (int, float)) else 0
    return tl


__all__ = (
    'AsciiCanvas',
    'AsciiCellPatch',
    'AsciiGridDiff',
    'AsciiTimeline',
    'AsciiTimelineFrame',
    'CanvasCell',
    'CanvasLayerInfo',
    'CanvasRegion',
    'canvas_from_grid',
    'canvas_from_text',
    'create_ascii_canvas',
    'create_ascii_timeline',
    'deserialize_ascii_canvas',
    'deserialize_ascii_timeline',
    'diff_ascii_grids',
)
