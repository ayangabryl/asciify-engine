# Port of engine/src/kit/dither-pattern.ts
#
# Pure, zero-dependency tileable SVG dither patterns (Bayer 4x4, Bayer 8x8, canonical 32x32 Void-and-Cluster
# blue-noise slice reusing `_blue_noise.py`, halftone, lines, and dots) for CSS backgrounds, badges, cards,
# dividers, and SSR HTML.
import math
import re
from typing import Any, Dict, Tuple
from urllib.parse import quote

from .._js import js_round
from ._blue_noise import BLUE_NOISE_RANKS
from .dither import bayer

DITHER_PATTERN_KINDS: Tuple[str, ...] = (
    'bayer4',
    'bayer8',
    'blue-noise',
    'halftone',
    'lines',
    'dots',
)

_BN32_SIZE = 32
# Canonical 32x32 slice of the 128x128 Void-and-Cluster blue-noise tile (quantized 14-bit -> 8-bit `rank >> 6`),
# matching BLUE_NOISE_PATTERN_RANKS in engine/src/kit/dither-pattern.ts byte-for-byte.
BLUE_NOISE_PATTERN_RANKS: Tuple[int, ...] = tuple(
    BLUE_NOISE_RANKS[(y << 7) | x] >> 6
    for y in range(_BN32_SIZE)
    for x in range(_BN32_SIZE)
)

_UNSAFE_COLOR_RE = re.compile(r'["\'<>\\]')


def _clamp(value: Any, lo: float, hi: float, fallback: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return fallback
    v = float(value)
    if not math.isfinite(v):
        return fallback
    return hi if v > hi else lo if v < lo else v


def _safe_color(value: Any, fallback: str) -> str:
    if not isinstance(value, str):
        return fallback
    trimmed = value.strip()
    if not trimmed or _UNSAFE_COLOR_RE.search(trimmed):
        return fallback
    return trimmed


def _fmt_num(value: float, digits: int = 2) -> str:
    """Formats a float matching JS `String(Number(value.toFixed(digits)))`."""
    rounded = round(float(value), digits)
    if rounded == 0:
        return '0'
    text = f'{rounded:.{digits}f}'
    if '.' in text:
        text = text.rstrip('0').rstrip('.')
    return text


def _fmt_coord(value: float) -> str:
    if isinstance(value, int) or value == int(value):
        return str(int(value))
    return _fmt_num(value, 4)


def _normalize_kind(kind: Any) -> str:
    if kind is None:
        return 'bayer8'
    raw = str(kind).strip().lower().replace('_', '-')
    if raw not in DITHER_PATTERN_KINDS:
        valid = ', '.join(DITHER_PATTERN_KINDS)
        raise ValueError(f'Unknown dither pattern kind {kind!r}; choose from: {valid}')
    return raw


def dither_pattern_svg(
    kind: str = 'bayer8',
    ink: str = '#111110',
    paper: str = 'transparent',
    density: float = 0.35,
    scale: float = 2,
    opacity: float = 1.0,
    dot_scale: float = 0.85,
) -> str:
    """Generates a pure, zero-WebGL tileable SVG dither pattern for CSS backgrounds, badges,
    cards, dividers, and SSR HTML. Matches `ditherPatternSvg()` in the JavaScript engine."""
    k = _normalize_kind(kind)
    ink_c = _safe_color(ink, '#111110')
    paper_c = _safe_color(paper, 'transparent')
    dens = _clamp(density, 0.0, 1.0, 0.35)
    sc = _clamp(scale, 1.0, 16.0, 2.0)
    op = _clamp(opacity, 0.0, 1.0, 1.0)
    ds = _clamp(dot_scale, 0.2, 1.1, 0.85)

    bg = f'<rect width="100%" height="100%" fill="{paper_c}"/>' if paper_c != 'transparent' else ''
    op_attr = f' fill-opacity="{_fmt_num(op, 3)}"' if op < 1.0 else ''

    if k in ('halftone', 'dots'):
        cell = max(4, js_round(sc * 4)) if k == 'halftone' else max(4, js_round(sc * 3))
        r = round(math.sqrt(dens) * (cell * 0.5) * ds, 2)
        half = round(cell * 0.5, 2)
        r_s = _fmt_num(r, 2)
        half_s = _fmt_num(half, 2)
        if k == 'halftone':
            size = cell * 2
            half2_s = _fmt_num(half + cell, 2)
            circles = (
                f'<circle cx="{half_s}" cy="{half_s}" r="{r_s}"/>'
                f'<circle cx="{half2_s}" cy="{half2_s}" r="{r_s}"/>'
            ) if r > 0.05 else ''
            return (
                f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
                f'viewBox="0 0 {size} {size}">{bg}<g fill="{ink_c}"{op_attr}>{circles}</g></svg>'
            )
        circle = f'<circle cx="{half_s}" cy="{half_s}" r="{r_s}"/>' if r > 0.05 else ''
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{cell}" height="{cell}" '
            f'viewBox="0 0 {cell} {cell}">{bg}<g fill="{ink_c}"{op_attr}>{circle}</g></svg>'
        )

    if k == 'lines':
        pitch = max(3, js_round(sc * 2))
        h = round(dens * pitch, 2)
        rect = f'<rect x="0" y="0" width="{pitch}" height="{_fmt_num(h, 2)}"/>' if h > 0.05 else ''
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{pitch}" height="{pitch}" '
            f'viewBox="0 0 {pitch} {pitch}" shape-rendering="crispEdges">'
            f'{bg}<g fill="{ink_c}"{op_attr}>{rect}</g></svg>'
        )

    grid = 4 if k == 'bayer4' else _BN32_SIZE if k == 'blue-noise' else 8
    px_size = _fmt_coord(grid * sc)
    sc_s = _fmt_coord(sc)
    segments = []
    ranks = BLUE_NOISE_PATTERN_RANKS
    for y in range(grid):
        run_start = -1
        for x in range(grid + 1):
            lit = False
            if x < grid:
                if k == 'blue-noise':
                    th = (ranks[(y << 5) | x] + 0.5) / 256.0
                else:
                    th = bayer(x, y, grid) + 0.5
                lit = dens > th
            if lit and run_start < 0:
                run_start = x
            elif not lit and run_start >= 0:
                w_s = _fmt_coord((x - run_start) * sc)
                segments.append(f'M{_fmt_coord(run_start * sc)} {_fmt_coord(y * sc)}h{w_s}v{sc_s}h-{w_s}z')
                run_start = -1
    path = f'<path fill="{ink_c}"{op_attr} d="{"".join(segments)}"/>' if segments else ''
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{px_size}" height="{px_size}" '
        f'viewBox="0 0 {px_size} {px_size}" shape-rendering="crispEdges">{bg}{path}</svg>'
    )


def dither_pattern_data_uri(
    kind: str = 'bayer8',
    ink: str = '#111110',
    paper: str = 'transparent',
    density: float = 0.35,
    scale: float = 2,
    opacity: float = 1.0,
    dot_scale: float = 0.85,
) -> str:
    """Returns a CSS `url("data:image/svg+xml,...")` value for zero-WebGL dither fills."""
    svg = dither_pattern_svg(
        kind=kind,
        ink=ink,
        paper=paper,
        density=density,
        scale=scale,
        opacity=opacity,
        dot_scale=dot_scale,
    )
    encoded = (
        quote(svg, safe="-_.!~*'()")
        .replace('%20', ' ')
        .replace('%3D', '=')
        .replace('%3A', ':')
        .replace('%2F', '/')
        .replace('%22', "'")
    )
    return f'url("data:image/svg+xml,{encoded}")'


def dither_pattern_css(
    kind: str = 'bayer8',
    ink: str = '#111110',
    paper: str = 'transparent',
    density: float = 0.35,
    scale: float = 2,
    opacity: float = 1.0,
    dot_scale: float = 0.85,
) -> Dict[str, str]:
    """Returns a CSS style dict (`backgroundImage`, `backgroundSize`, `backgroundRepeat`,
    `imageRendering`, and optional `backgroundColor`) with zero WebGL contexts."""
    k = _normalize_kind(kind)
    sc = _clamp(scale, 1.0, 16.0, 2.0)
    paper_c = _safe_color(paper, 'transparent')
    if k == 'bayer4':
        tile = 4 * sc
    elif k == 'blue-noise':
        tile = _BN32_SIZE * sc
    elif k == 'halftone':
        tile = max(4, js_round(sc * 4)) * 2
    elif k == 'dots':
        tile = max(4, js_round(sc * 3))
    elif k == 'lines':
        tile = max(3, js_round(sc * 2))
    else:
        tile = 8 * sc
    tile_s = _fmt_coord(tile)
    style: Dict[str, str] = {
        'backgroundImage': dither_pattern_data_uri(
            kind=k,
            ink=ink,
            paper='transparent',
            density=density,
            scale=sc,
            opacity=opacity,
            dot_scale=dot_scale,
        ),
        'backgroundSize': f'{tile_s}px {tile_s}px',
        'backgroundRepeat': 'repeat',
        'imageRendering': 'pixelated',
    }
    if paper_c != 'transparent':
        style['backgroundColor'] = paper_c
    return style


__all__ = (
    'BLUE_NOISE_PATTERN_RANKS',
    'DITHER_PATTERN_KINDS',
    'dither_pattern_css',
    'dither_pattern_data_uri',
    'dither_pattern_svg',
)
