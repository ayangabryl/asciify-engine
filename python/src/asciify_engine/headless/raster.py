# Pure-Python zero-dependency PNG/APNG encoder, GIF89a LZW encoder with median-cut quantization,
# and crisp bitmap + anti-aliased shape rasterizer for AsciiGrid.
import math
import re
import struct
import zlib
from typing import Dict, List, Optional, Sequence, Tuple, Union

from .._js import js_round
from ..diagram.width import grapheme_width, graphemes
from .format import block_shape, box_drawing_shape

RgbTuple = Tuple[int, int, int]

_PNG_SIG = b'\x89PNG\r\n\x1a\n'
_HEX_RE = re.compile(r'^#?([0-9a-f]{3}|[0-9a-f]{6})$', re.IGNORECASE)
_PLAIN_ASCII_RE = re.compile(r'^[\x20-\x7e]*$')

# Built-in crisp 5x7 monospace bitmap font for printable ASCII (0x20..0x7E) plus common editorial/geometric glyphs.
# Each entry has 7 rows; bit 4 (0x10) is the leftmost pixel and bit 0 (0x01) is the rightmost pixel.
FONT_5X7: Dict[str, Tuple[int, int, int, int, int, int, int]] = {
    ' ': (0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00),
    '!': (0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04),
    '"': (0x0A, 0x0A, 0x0A, 0x00, 0x00, 0x00, 0x00),
    '#': (0x0A, 0x0A, 0x1F, 0x0A, 0x1F, 0x0A, 0x0A),
    '$': (0x04, 0x0F, 0x14, 0x0E, 0x05, 0x1E, 0x04),
    '%': (0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03),
    '&': (0x0C, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0D),
    "'": (0x06, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00),
    '(': (0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02),
    ')': (0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08),
    '*': (0x00, 0x04, 0x15, 0x0E, 0x15, 0x04, 0x00),
    '+': (0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00),
    ',': (0x00, 0x00, 0x00, 0x00, 0x06, 0x04, 0x08),
    '-': (0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00),
    '.': (0x00, 0x00, 0x00, 0x00, 0x00, 0x06, 0x06),
    '/': (0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10),
    '0': (0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E),
    '1': (0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E),
    '2': (0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F),
    '3': (0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E),
    '4': (0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02),
    '5': (0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E),
    '6': (0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E),
    '7': (0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08),
    '8': (0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E),
    '9': (0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C),
    ':': (0x00, 0x06, 0x06, 0x00, 0x06, 0x06, 0x00),
    ';': (0x00, 0x06, 0x06, 0x00, 0x06, 0x04, 0x08),
    '<': (0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02),
    '=': (0x00, 0x00, 0x1F, 0x00, 0x1F, 0x00, 0x00),
    '>': (0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08),
    '?': (0x0E, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04),
    '@': (0x0E, 0x11, 0x17, 0x15, 0x17, 0x10, 0x0E),
    'A': (0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11),
    'B': (0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E),
    'C': (0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E),
    'D': (0x1C, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1C),
    'E': (0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F),
    'F': (0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10),
    'G': (0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F),
    'H': (0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11),
    'I': (0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E),
    'J': (0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C),
    'K': (0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11),
    'L': (0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F),
    'M': (0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11),
    'N': (0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11),
    'O': (0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E),
    'P': (0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10),
    'Q': (0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D),
    'R': (0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11),
    'S': (0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E),
    'T': (0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04),
    'U': (0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E),
    'V': (0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04),
    'W': (0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11),
    'X': (0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11),
    'Y': (0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04),
    'Z': (0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F),
    '[': (0x0E, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0E),
    '\\': (0x10, 0x10, 0x08, 0x04, 0x02, 0x01, 0x01),
    ']': (0x0E, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0E),
    '^': (0x04, 0x0A, 0x11, 0x00, 0x00, 0x00, 0x00),
    '_': (0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1F),
    '`': (0x08, 0x04, 0x02, 0x00, 0x00, 0x00, 0x00),
    'a': (0x00, 0x00, 0x0E, 0x01, 0x0F, 0x11, 0x0F),
    'b': (0x10, 0x10, 0x1E, 0x11, 0x11, 0x11, 0x1E),
    'c': (0x00, 0x00, 0x0E, 0x11, 0x10, 0x11, 0x0E),
    'd': (0x01, 0x01, 0x0F, 0x11, 0x11, 0x11, 0x0F),
    'e': (0x00, 0x00, 0x0E, 0x11, 0x1F, 0x10, 0x0E),
    'f': (0x06, 0x08, 0x1E, 0x08, 0x08, 0x08, 0x08),
    'g': (0x00, 0x00, 0x0F, 0x11, 0x0F, 0x01, 0x0E),
    'h': (0x10, 0x10, 0x1E, 0x11, 0x11, 0x11, 0x11),
    'i': (0x04, 0x00, 0x0C, 0x04, 0x04, 0x04, 0x0E),
    'j': (0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0C),
    'k': (0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12),
    'l': (0x0C, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E),
    'm': (0x00, 0x00, 0x1A, 0x15, 0x15, 0x15, 0x11),
    'n': (0x00, 0x00, 0x1E, 0x11, 0x11, 0x11, 0x11),
    'o': (0x00, 0x00, 0x0E, 0x11, 0x11, 0x11, 0x0E),
    'p': (0x00, 0x00, 0x1E, 0x11, 0x1E, 0x10, 0x10),
    'q': (0x00, 0x00, 0x0F, 0x11, 0x0F, 0x01, 0x01),
    'r': (0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10),
    's': (0x00, 0x00, 0x0F, 0x10, 0x0E, 0x01, 0x1E),
    't': (0x08, 0x08, 0x1E, 0x08, 0x08, 0x09, 0x06),
    'u': (0x00, 0x00, 0x11, 0x11, 0x11, 0x11, 0x0F),
    'v': (0x00, 0x00, 0x11, 0x11, 0x11, 0x0A, 0x04),
    'w': (0x00, 0x00, 0x11, 0x11, 0x15, 0x15, 0x0A),
    'x': (0x00, 0x00, 0x11, 0x0A, 0x04, 0x0A, 0x11),
    'y': (0x00, 0x00, 0x11, 0x11, 0x0F, 0x01, 0x0E),
    'z': (0x00, 0x00, 0x1F, 0x02, 0x04, 0x08, 0x1F),
    '{': (0x02, 0x04, 0x04, 0x08, 0x04, 0x04, 0x02),
    '|': (0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04),
    '}': (0x08, 0x04, 0x04, 0x02, 0x04, 0x04, 0x08),
    '~': (0x00, 0x00, 0x08, 0x15, 0x02, 0x00, 0x00),
    # Common non-ASCII symbols from CHARACTER_SETS
    '·': (0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00),
    '∙': (0x00, 0x00, 0x04, 0x0E, 0x04, 0x00, 0x00),
    '•': (0x00, 0x00, 0x0E, 0x0E, 0x0E, 0x00, 0x00),
    '●': (0x00, 0x0E, 0x1F, 0x1F, 0x1F, 0x0E, 0x00),
    '○': (0x00, 0x0E, 0x11, 0x11, 0x11, 0x0E, 0x00),
    '◎': (0x00, 0x0E, 0x11, 0x15, 0x11, 0x0E, 0x00),
    '◉': (0x0E, 0x11, 0x15, 0x1F, 0x15, 0x11, 0x0E),
    '◇': (0x00, 0x04, 0x0A, 0x11, 0x0A, 0x04, 0x00),
    '◈': (0x00, 0x04, 0x0A, 0x15, 0x0A, 0x04, 0x00),
    '◆': (0x00, 0x04, 0x0E, 0x1F, 0x0E, 0x04, 0x00),
    '△': (0x00, 0x04, 0x04, 0x0A, 0x0A, 0x1F, 0x00),
    '▲': (0x00, 0x04, 0x0E, 0x0E, 0x1F, 0x1F, 0x00),
    '□': (0x00, 0x1F, 0x11, 0x11, 0x11, 0x1F, 0x00),
    '■': (0x00, 0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x00),
    '★': (0x04, 0x0E, 0x1F, 0x0E, 0x1B, 0x11, 0x00),
    '☆': (0x04, 0x0A, 0x1B, 0x0A, 0x11, 0x00, 0x00),
    '✦': (0x04, 0x04, 0x0E, 0x1F, 0x0E, 0x04, 0x04),
    '×': (0x00, 0x00, 0x11, 0x0A, 0x04, 0x0A, 0x11),
    '÷': (0x00, 0x04, 0x00, 0x1F, 0x00, 0x04, 0x00),
    '±': (0x00, 0x04, 0x1F, 0x04, 0x00, 0x1F, 0x00),
    '∞': (0x00, 0x00, 0x0A, 0x15, 0x15, 0x0A, 0x00),
    '¦': (0x04, 0x04, 0x04, 0x00, 0x04, 0x04, 0x04),
    '╱': (0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10),
    '╲': (0x10, 0x10, 0x08, 0x04, 0x02, 0x01, 0x01),
    '╳': (0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11),
}

_MASK_CACHE: Dict[Tuple[str, int, int], bytes] = {}
_MASK_CACHE_MAX = 2048


def _parse_rgb_opt(value: Union[None, str, Sequence[int]]) -> Optional[RgbTuple]:
    if value is None:
        return None
    if isinstance(value, str):
        s = value.strip().lower()
        if not s or s in ('transparent', 'none'):
            return None
        m = _HEX_RE.match(s)
        if not m:
            raise ValueError(f'Invalid hex colour {value!r}')
        h = m.group(1)
        if len(h) == 3:
            h = h[0] * 2 + h[1] * 2 + h[2] * 2
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
    if isinstance(value, (tuple, list)) and len(value) >= 3:
        return (
            max(0, min(255, int(value[0]))),
            max(0, min(255, int(value[1]))),
            max(0, min(255, int(value[2]))),
        )
    raise ValueError(f'Invalid colour value {value!r}')


def _dist_to_seg(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    vx, vy = bx - ax, by - ay
    l2 = vx * vx + vy * vy
    if l2 < 1e-9:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * vx + (py - ay) * vy) / l2))
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


def _glyph_mask(ch: str, w: int, h: int) -> bytes:
    key = (ch, w, h)
    cached = _MASK_CACHE.get(key)
    if cached is not None:
        return cached
    if len(_MASK_CACHE) >= _MASK_CACHE_MAX:
        _MASK_CACHE.clear()

    mask = bytearray(w * h)
    code = ord(ch[0]) if ch else 32
    block = block_shape(ch)
    if block is not None:
        rects, alpha = block
        level = js_round(255 * (1.0 if alpha is None else alpha))
        for x0, x1, y0, y1 in rects:
            px0, px1 = (x0 / 8.0) * w, (x1 / 8.0) * w
            py0, py1 = (y0 / 24.0) * h, (y1 / 24.0) * h
            for y in range(max(0, math.floor(py0)), min(h, math.ceil(py1))):
                cy = min(y + 1, py1) - max(y, py0)
                if cy <= 0:
                    continue
                row_off = y * w
                for x in range(max(0, math.floor(px0)), min(w, math.ceil(px1))):
                    cx = min(x + 1, px1) - max(x, px0)
                    if cx <= 0:
                        continue
                    v = mask[row_off + x] + js_round(level * cx * cy)
                    mask[row_off + x] = 255 if v > 255 else v
    elif 0x2801 <= code <= 0x28FF:
        bits = code - 0x2800
        r = max(0.6, min(w / 4.0, h / 8.0) * 0.72)
        r2 = r * r
        dots = (
            (0x01, 0, 0), (0x02, 0, 1), (0x04, 0, 2), (0x40, 0, 3),
            (0x08, 1, 0), (0x10, 1, 1), (0x20, 1, 2), (0x80, 1, 3),
        )
        for bit, dx, dy in dots:
            if not (bits & bit):
                continue
            cx = ((dx + 0.5) / 2.0) * w
            cy = ((dy + 0.5) / 4.0) * h
            for y in range(max(0, math.floor(cy - r - 1)), min(h, math.ceil(cy + r) + 1)):
                for x in range(max(0, math.floor(cx - r - 1)), min(w, math.ceil(cx + r) + 1)):
                    inside = 0
                    for sy in range(4):
                        ddy = y + (sy + 0.5) / 4.0 - cy
                        for sx in range(4):
                            ddx = x + (sx + 0.5) / 4.0 - cx
                            if ddx * ddx + ddy * ddy <= r2:
                                inside += 1
                    if inside:
                        cov = js_round((inside / 16.0) * 255)
                        idx = y * w + x
                        if cov > mask[idx]:
                            mask[idx] = cov
    elif 0x2500 <= code <= 0x257F:
        box = box_drawing_shape(ch)
        if box is not None:
            light_half = max(0.55, min(w, h) * 0.068)
            heavy_half = light_half * 1.9
            segs = [
                (ax * w, ay * h, bx * w, by * h, heavy_half if heavy else light_half)
                for ax, ay, bx, by, heavy in box['lines']
            ]
            for ax, ay, cx, cy, bx, by in box['arcs']:
                steps = 8
                px_p, py_p = ax * w, ay * h
                for step in range(1, steps + 1):
                    t = step / steps
                    u = 1.0 - t
                    nx = (u * u * ax + 2 * u * t * cx + t * t * bx) * w
                    ny = (u * u * ay + 2 * u * t * cy + t * t * by) * h
                    segs.append((px_p, py_p, nx, ny, light_half))
                    px_p, py_p = nx, ny
            for y in range(h):
                py = y + 0.5
                row_off = y * w
                for x in range(w):
                    px = x + 0.5
                    best = 0.0
                    for ax, ay, bx, by, hr in segs:
                        d = _dist_to_seg(px, py, ax, ay, bx, by)
                        cov = hr + 0.55 - d
                        if cov > best:
                            best = 1.0 if cov > 1.0 else cov
                    if best > 0:
                        mask[row_off + x] = js_round(best * 255)
    else:
        bitmap = FONT_5X7.get(ch)
        if bitmap is None:
            # Deterministic fallback: render CJK/unknown non-space glyphs as a crisp inset block or '?'
            if ch.strip():
                bitmap = FONT_5X7['?'] if code < 0x80 else (0x0E, 0x1B, 0x15, 0x1F, 0x15, 0x1B, 0x0E)
            else:
                bitmap = FONT_5X7[' ']
        # Inset slightly (1px margin when cell is large enough) so adjacent characters breathe cleanly.
        pad_x = 1 if w >= 7 else 0
        pad_y = 1 if h >= 9 else 0
        inner_w = max(1, w - pad_x * 2)
        inner_h = max(1, h - pad_y * 2)
        for y in range(inner_h):
            # Sample rows [0..6] via box coverage over 5x7 source bitmap for crisp scaling at any font_size
            sy0 = (y * 7.0) / inner_h
            sy1 = ((y + 1) * 7.0) / inner_h
            by0 = max(0, math.floor(sy0))
            by1 = min(7, math.ceil(sy1))
            row_off = (y + pad_y) * w + pad_x
            for x in range(inner_w):
                sx0 = (x * 5.0) / inner_w
                sx1 = ((x + 1) * 5.0) / inner_w
                bx0 = max(0, math.floor(sx0))
                bx1 = min(5, math.ceil(sx1))
                lit_area = 0.0
                total_area = 0.0
                for by in range(by0, by1):
                    cy = min(by + 1, sy1) - max(by, sy0)
                    row_bits = bitmap[by]
                    for bx in range(bx0, bx1):
                        cx = min(bx + 1, sx1) - max(bx, sx0)
                        area = cx * cy
                        total_area += area
                        if (row_bits >> (4 - bx)) & 1:
                            lit_area += area
                if lit_area > 0 and total_area > 0:
                    mask[row_off + x] = min(255, js_round((lit_area / total_area) * 255))

    out = bytes(mask)
    _MASK_CACHE[key] = out
    return out


def rasterize_grid(
    grid,
    font_size: int = 12,
    background: Union[None, str, Sequence[int]] = '#0b0b0c',
    ink: Union[None, str, Sequence[int]] = None,
    color: bool = True,
) -> Tuple[bytes, int, int]:
    """Rasterizes an `AsciiGrid` into crisp RGBA pixels `(rgba_bytes, width, height)` using the
    built-in 5x7 bitmap glyph table plus exact anti-aliased block/octant/braille/box-drawing shapes."""
    ch = max(4, js_round(font_size))
    aspect = getattr(grid, 'cell_aspect', None)
    aspect_f = float(aspect) if aspect and aspect > 0 else 2.0
    cw = max(2, js_round(ch / aspect_f))
    cols, rows = int(grid.columns), int(grid.rows)
    width, height = cols * cw, rows * ch
    data = bytearray(width * height * 4)

    ground = _parse_rgb_opt(background)
    if ground is not None:
        pixel = bytes((ground[0], ground[1], ground[2], 255))
        data[:] = pixel * (width * height)

    default_ink = _parse_rgb_opt(ink)
    if default_ink is None:
        default_ink = (17, 17, 16) if getattr(grid, 'background', 'dark') == 'light' else (244, 243, 239)

    colors = grid.colors if color else None
    backs = getattr(grid, 'backgrounds', None) if color else None
    alpha = getattr(grid, 'alpha', None)

    for r in range(rows):
        line = grid.lines[r] if r < len(grid.lines) else ''
        ascii_only = bool(_PLAIN_ASCII_RE.match(line))
        cells = list(line) if ascii_only else graphemes(line)
        wide_step = (not ascii_only) and len(cells) < cols
        col = 0
        for idx_c, glyph in enumerate(cells):
            if col >= cols:
                break
            step = max(1, grapheme_width(glyph)) if wide_step else 1
            cell_idx = r * cols + col
            at = cell_idx * 3
            cover = alpha[cell_idx] if alpha is not None else 255
            cell_w = cw * (2 if step == 2 and col + 1 < cols else 1)

            if backs is not None and cover == 255:
                br, bg_c, bb = backs[at], backs[at + 1], backs[at + 2]
                bg_row = bytes((br, bg_c, bb, 255)) * cell_w
                for y in range(ch):
                    off = ((r * ch + y) * width + col * cw) * 4
                    data[off:off + cell_w * 4] = bg_row

            if glyph != ' ' and glyph != '' and cover > 0:
                mask = _glyph_mask(glyph, cell_w, ch)
                fr, fg_c, fb = (colors[at], colors[at + 1], colors[at + 2]) if colors is not None else default_ink
                cov_scale = cover / 255.0 if cover < 255 else 1.0
                for y in range(ch):
                    m_off = y * cell_w
                    row_base = ((r * ch + y) * width + col * cw) * 4
                    for x in range(cell_w):
                        m = mask[m_off + x]
                        if not m:
                            continue
                        a = (m / 255.0) * cov_scale
                        o = row_base + x * 4
                        under = data[o + 3] / 255.0
                        out_a = a + under * (1.0 - a)
                        if out_a <= 0:
                            continue
                        inv_a = under * (1.0 - a)
                        data[o] = js_round((fr * a + data[o] * inv_a) / out_a)
                        data[o + 1] = js_round((fg_c * a + data[o + 1] * inv_a) / out_a)
                        data[o + 2] = js_round((fb * a + data[o + 2] * inv_a) / out_a)
                        data[o + 3] = js_round(out_a * 255.0)
            col += step

    return bytes(data), width, height


# ── Pure-Python PNG & APNG encoder (stdlib zlib + struct) ──

def _png_chunk(chunk_type: bytes, body: bytes) -> bytes:
    crc = zlib.crc32(chunk_type)
    crc = zlib.crc32(body, crc) & 0xFFFFFFFF
    return struct.pack('>I', len(body)) + chunk_type + body + struct.pack('>I', crc)


def _as_bytes(buf) -> bytes:
    if isinstance(buf, bytes):
        return buf
    if isinstance(buf, (bytearray, memoryview)):
        return bytes(buf)
    return bytes(int(v) & 255 for v in buf)


def _deflate_scanlines(raw_pixels: bytes, width: int, height: int, channels: int) -> bytes:
    stride = width * channels
    buf = bytearray((stride + 1) * height)
    for y in range(height):
        src_off = y * stride
        dst_off = y * (stride + 1)
        buf[dst_off] = 0  # Filter type 0 (None)
        buf[dst_off + 1:dst_off + 1 + stride] = raw_pixels[src_off:src_off + stride]
    return zlib.compress(bytes(buf), level=6)


def encode_png(rgba, width: int, height: int) -> bytes:
    """Encodes RGBA (or RGB) pixel bytes into a valid PNG byte stream using only Python stdlib `zlib` and `struct`."""
    w, h = int(width), int(height)
    if w <= 0 or h <= 0:
        raise ValueError(f'PNG dimensions must be positive, got {w}x{h}')
    raw = _as_bytes(rgba)
    if len(raw) == w * h * 4:
        channels, color_type = 4, 6
    elif len(raw) == w * h * 3:
        channels, color_type = 3, 2
    elif len(raw) == w * h:
        channels, color_type = 1, 0
    else:
        raise ValueError(f'Expected {w * h * 4} RGBA (or {w * h * 3} RGB) bytes for {w}x{h}, got {len(raw)}')
    ihdr = struct.pack('>IIBBBBB', w, h, 8, color_type, 0, 0, 0)
    idat = _deflate_scanlines(raw, w, h, channels)
    return _PNG_SIG + _png_chunk(b'IHDR', ihdr) + _png_chunk(b'IDAT', idat) + _png_chunk(b'IEND', b'')


def encode_apng(
    frames: Sequence[bytes],
    width: int,
    height: int,
    delays_ms: Optional[Sequence[int]] = None,
    loop: bool = True,
) -> bytes:
    """Encodes one or more RGBA frames as a PNG / animated APNG."""
    if not frames:
        raise ValueError('encode_apng requires at least one frame')
    if len(frames) == 1:
        return encode_png(frames[0], width, height)
    w, h = int(width), int(height)
    if w <= 0 or h <= 0:
        raise ValueError(f'APNG dimensions must be positive, got {w}x{h}')
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    actl = struct.pack('>II', len(frames), 0 if loop else 1)
    parts = [_PNG_SIG, _png_chunk(b'IHDR', ihdr), _png_chunk(b'acTL', actl)]
    seq = 0
    for i, frame in enumerate(frames):
        raw = _as_bytes(frame)
        if len(raw) != w * h * 4:
            raise ValueError(f'Frame {i}: expected {w * h * 4} RGBA bytes, got {len(raw)}')
        delay = max(1, int(delays_ms[i])) if delays_ms is not None and i < len(delays_ms) else 100
        fctl = struct.pack('>IIIIIHHBB', seq, w, h, 0, 0, delay, 1000, 0, 0)
        seq += 1
        parts.append(_png_chunk(b'fcTL', fctl))
        compressed = _deflate_scanlines(raw, w, h, 4)
        if i == 0:
            parts.append(_png_chunk(b'IDAT', compressed))
        else:
            parts.append(_png_chunk(b'fdAT', struct.pack('>I', seq) + compressed))
            seq += 1
    parts.append(_png_chunk(b'IEND', b''))
    return b''.join(parts)


# ── Pure-Python GIF89a + variable-width LZW + median-cut quantizer ──

def _quantize_frame(rgba: bytes, width: int, height: int) -> Tuple[List[RgbTuple], bytes, Optional[int]]:
    """Quantizes an RGBA frame to <= 256 colours via exact palette (fast path) or 5-bit RGB median-cut."""
    n = width * height
    has_transparent = False
    unique: Dict[RgbTuple, int] = {}
    too_many = False

    for i in range(0, n * 4, 4):
        if rgba[i + 3] < 128:
            has_transparent = True
            continue
        rgb = (rgba[i], rgba[i + 1], rgba[i + 2])
        if rgb not in unique:
            if len(unique) >= 256:
                too_many = True
                break
            unique[rgb] = len(unique)

    max_opaque = 255 if has_transparent else 256
    if not too_many and len(unique) <= max_opaque:
        palette = list(unique.keys())
        if not palette:
            palette = [(0, 0, 0)]
        trans_idx: Optional[int] = None
        if has_transparent:
            trans_idx = len(palette)
            palette.append((0, 0, 0))
        indices = bytearray(n)
        for p in range(n):
            o = p * 4
            if rgba[o + 3] < 128 and trans_idx is not None:
                indices[p] = trans_idx
            else:
                indices[p] = unique[(rgba[o], rgba[o + 1], rgba[o + 2])]
        return palette, bytes(indices), trans_idx

    # 5-bit RGB histogram (32x32x32 buckets) + weighted median-cut.
    hist: Dict[int, List[int]] = {}
    for i in range(0, n * 4, 4):
        if rgba[i + 3] < 128:
            has_transparent = True
            continue
        r, g, b = rgba[i], rgba[i + 1], rgba[i + 2]
        key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
        entry = hist.get(key)
        if entry is None:
            hist[key] = [1, r, g, b]
        else:
            entry[0] += 1
            entry[1] += r
            entry[2] += g
            entry[3] += b

    max_opaque = 255 if has_transparent else 256
    # Items: (r_avg, g_avg, b_avg, count, key)
    buckets = [
        (v[1] / v[0], v[2] / v[0], v[3] / v[0], v[0], k)
        for k, v in hist.items()
    ]
    if not buckets:
        palette = [(0, 0, 0)]
        trans_idx = 1 if has_transparent else None
        if trans_idx is not None:
            palette.append((0, 0, 0))
        return palette, bytes([trans_idx or 0] * n), trans_idx

    boxes: List[List[Tuple[float, float, float, int, int]]] = [buckets]
    while len(boxes) < max_opaque:
        # Pick splittable box with largest channel spread * log-weight.
        best_idx = -1
        best_score = -1.0
        best_axis = 0
        for idx, box in enumerate(boxes):
            if len(box) <= 1:
                continue
            r_vals = [c[0] for c in box]
            g_vals = [c[1] for c in box]
            b_vals = [c[2] for c in box]
            spans = (max(r_vals) - min(r_vals), max(g_vals) - min(g_vals), max(b_vals) - min(b_vals))
            axis = 0 if spans[0] >= spans[1] and spans[0] >= spans[2] else (1 if spans[1] >= spans[2] else 2)
            score = spans[axis]
            if score > best_score:
                best_score = score
                best_idx = idx
                best_axis = axis
        if best_idx < 0 or best_score <= 0:
            break
        box = boxes.pop(best_idx)
        box.sort(key=lambda c: c[best_axis])
        total_w = sum(c[3] for c in box)
        half_w = total_w * 0.5
        acc = 0
        split = 1
        for i, item in enumerate(box):
            acc += item[3]
            if acc >= half_w and i >= 0:
                split = max(1, min(len(box) - 1, i + 1))
                break
        boxes.append(box[:split])
        boxes.append(box[split:])

    palette: List[RgbTuple] = []
    bucket_to_pal: Dict[int, int] = {}
    for pal_i, box in enumerate(boxes):
        tw = sum(c[3] for c in box)
        sr = sum(c[0] * c[3] for c in box)
        sg = sum(c[1] * c[3] for c in box)
        sb = sum(c[2] * c[3] for c in box)
        palette.append((
            max(0, min(255, js_round(sr / tw))),
            max(0, min(255, js_round(sg / tw))),
            max(0, min(255, js_round(sb / tw))),
        ))
        for item in box:
            bucket_to_pal[item[4]] = pal_i

    trans_idx = None
    if has_transparent:
        trans_idx = len(palette)
        palette.append((0, 0, 0))

    indices = bytearray(n)
    for p in range(n):
        o = p * 4
        if rgba[o + 3] < 128 and trans_idx is not None:
            indices[p] = trans_idx
        else:
            key = ((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3)
            indices[p] = bucket_to_pal[key]
    return palette, bytes(indices), trans_idx


def _lzw_encode(indices: bytes, min_code_size: int) -> bytes:
    """GIF variable-width LZW compressor (2..12 bits with Clear-code table resets)."""
    clear_code = 1 << min_code_size
    eoi_code = clear_code + 1
    code_size = min_code_size + 1
    next_code = eoi_code + 1
    max_table = 4096

    out = bytearray()
    bit_buf = 0
    bit_count = 0

    def emit(code: int, width: int) -> None:
        nonlocal bit_buf, bit_count
        bit_buf |= code << bit_count
        bit_count += width
        while bit_count >= 8:
            out.append(bit_buf & 0xFF)
            bit_buf >>= 8
            bit_count -= 8

    emit(clear_code, code_size)
    if indices:
        table: Dict[int, int] = {}
        prefix = indices[0]
        for k in indices[1:]:
            key = (prefix << 8) | k
            found = table.get(key)
            if found is not None:
                prefix = found
            else:
                emit(prefix, code_size)
                if next_code < max_table:
                    table[key] = next_code
                    next_code += 1
                    if next_code > (1 << code_size) and code_size < 12:
                        code_size += 1
                else:
                    emit(clear_code, code_size)
                    table.clear()
                    next_code = eoi_code + 1
                    code_size = min_code_size + 1
                prefix = k
        emit(prefix, code_size)
    emit(eoi_code, code_size)
    if bit_count > 0:
        out.append(bit_buf & 0xFF)

    # Wrap in GIF sub-blocks (max 255 bytes each) terminated by 0x00.
    blocks = bytearray()
    blocks.append(min_code_size)
    mv = memoryview(out)
    pos = 0
    total = len(out)
    while pos < total:
        chunk_len = min(255, total - pos)
        blocks.append(chunk_len)
        blocks.extend(mv[pos:pos + chunk_len])
        pos += chunk_len
    blocks.append(0)
    return bytes(blocks)


def _pack_color_table(palette: Sequence[RgbTuple]) -> Tuple[bytes, int, int]:
    """Pads palette to a power-of-two size (2..256) and returns `(rgb_bytes, table_bits, min_code_size)`."""
    n = max(2, len(palette))
    bits = 1
    while (1 << bits) < n and bits < 8:
        bits += 1
    table_size = 1 << bits
    raw = bytearray(table_size * 3)
    for i, (r, g, b) in enumerate(palette[:table_size]):
        raw[i * 3] = r
        raw[i * 3 + 1] = g
        raw[i * 3 + 2] = b
    return bytes(raw), bits, max(2, bits)


def encode_gif(
    frames: Union[bytes, bytearray, Sequence[bytes]],
    width: int,
    height: int,
    delay_cs: Union[int, Sequence[int]] = 10,
    loop: Union[bool, int] = True,
) -> bytes:
    """Encodes one or more RGBA frames into a valid GIF89a byte stream using pure-Python
    median-cut quantization and variable-width LZW compression (zero external dependencies)."""
    w, h = int(width), int(height)
    if w <= 0 or h <= 0 or w > 65535 or h > 65535:
        raise ValueError(f'GIF dimensions must be in 1..65535, got {w}x{h}')
    if isinstance(frames, (bytes, bytearray, memoryview)):
        frame_list = [_as_bytes(frames)]
    else:
        frame_list = [_as_bytes(f) for f in frames]
    if not frame_list:
        raise ValueError('encode_gif requires at least one frame')

    expected = w * h * 4
    quantized = []
    for idx, raw in enumerate(frame_list):
        if len(raw) != expected:
            raise ValueError(f'Frame {idx}: expected {expected} RGBA bytes, got {len(raw)}')
        quantized.append(_quantize_frame(raw, w, h))

    parts: List[bytes] = [b'GIF89a']
    # Logical Screen Descriptor: no global color table (each frame ships its optimal local palette).
    parts.append(struct.pack('<HHBBB', w, h, 0x70, 0, 0))

    # Netscape 2.0 looping application extension when multi-frame and loop enabled.
    if len(quantized) > 1 and loop is not False:
        repeat = 0 if loop is True else max(0, min(65535, int(loop)))
        parts.append(b'\x21\xff\x0bNETSCAPE2.0\x03\x01' + struct.pack('<H', repeat) + b'\x00')

    for i, (palette, indices, trans_idx) in enumerate(quantized):
        if isinstance(delay_cs, (list, tuple)):
            d_cs = max(0, min(65535, int(delay_cs[i]) if i < len(delay_cs) else 10))
        else:
            d_cs = max(0, min(65535, int(delay_cs)))
        # Graphic Control Extension: disposal=2 (restore to background) when transparent, else 0.
        if trans_idx is not None:
            gce_packed = 0x09  # disposal=2 (0x08) | transparent flag (0x01)
            t_byte = trans_idx
        else:
            gce_packed = 0x04 if len(quantized) > 1 else 0x00  # disposal=1 (do not dispose)
            t_byte = 0
        parts.append(b'\x21\xf9\x04' + struct.pack('<BHB', gce_packed, d_cs, t_byte) + b'\x00')

        ct_bytes, bits, min_code_size = _pack_color_table(palette)
        # Image Descriptor with Local Color Table flag (0x80) | (bits - 1).
        parts.append(b'\x2c' + struct.pack('<HHHHB', 0, 0, w, h, 0x80 | (bits - 1)))
        parts.append(ct_bytes)
        parts.append(_lzw_encode(indices, min_code_size))

    parts.append(b'\x3b')  # GIF Trailer
    return b''.join(parts)


__all__ = (
    'FONT_5X7',
    'encode_apng',
    'encode_gif',
    'encode_png',
    'rasterize_grid',
)
