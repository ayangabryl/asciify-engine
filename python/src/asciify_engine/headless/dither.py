# Port of engine/src/studio/dither.ts, STUDIO_PALETTES & DITHER_ALGORITHMS from engine/src/studio/model.ts,
# and canonical PALETTES from engine/src/taxonomy.ts.
#
# Perceptual OKLab / linear-light / sRGB / luminance palette quantization and dithering across all 19 Studio
# dither engines (Floyd-Steinberg, Atkinson, Stucki, Sierra, Sierra-Lite, Burkes, Jarvis, Bayer 2/4/8/16,
# Void-and-Cluster Blue Noise, Riemersma Hilbert-curve, Halftone, Lines, Vertical/Diagonal lines, Radial, Noise).
import math
import re
from array import array
from typing import Any, Optional, Sequence

from .._js import js_cbrt, js_pow, js_round, to_uint8
from ._blue_noise import BLUE_NOISE_MASK, BLUE_NOISE_RANKS, BLUE_NOISE_SIZE, blue_noise_at, blue_noise_rgb_at

# Canonical 20-entry algorithm registry matching engine/src/studio/model.ts ('none' + 19 OKLab dither engines).
DITHER_ALGORITHMS = (
    'none',
    'bayer2',
    'bayer4',
    'bayer8',
    'bayer16',
    'floyd-steinberg',
    'atkinson',
    'stucki',
    'sierra',
    'sierra-lite',
    'burkes',
    'jarvis',
    'halftone',
    'lines',
    'noise',
    'vertical-lines',
    'diagonal-lines',
    'radial',
    'blue-noise',
    'riemersma',
)

# Legacy / convenience aliases (matches engine/src/mcp.ts LEGACY_DITHER_REPLACEMENTS).
DITHER_ALIASES = {
    'sierra-two-row': 'sierra',
    'clustered-dot': 'halftone',
    'white-noise': 'noise',
    'threshold': 'none',
    'crosshatch': 'diagonal-lines',
}

STUDIO_DITHER_SET = frozenset(a for a in DITHER_ALGORITHMS if a != 'none')

# Canonical unified palette groups from engine/src/taxonomy.ts (21 palettes across editorial, graphic, editor).
PALETTE_GROUPS = {
    'editorial': {
        'paper': ('#fbfbfa', '#e6e4de', '#9c9990', '#44423d', '#111110'),
        'obsidian': ('#0b0b0a', '#1d1d1b', '#575752', '#b8b8b0', '#f4f3ef'),
        'gelatin': ('#0b0b0d', '#2b2d34', '#727684', '#c5c9d4', '#f6f7fa'),
        'cyanotype': ('#061124', '#10346e', '#2d76d6', '#8ec7fa', '#f0f7ff'),
        'risograph': ('#140907', '#7a190e', '#e8481e', '#f5ac6e', '#fcf3e8'),
        'vermilion': ('#120908', '#6b1912', '#d9381e', '#f48c6b', '#fff4ef'),
        'amber': ('#110c06', '#5e3c0e', '#c97b18', '#f2bd5c', '#fff7e6'),
        'sepia': ('#17120d', '#4d3c2c', '#8c7258', '#cbb49a', '#f7efe4'),
    },
    'graphic': {
        'asciify': ('#0b0b0a', '#2b2166', '#5b4bd1', '#9d8cff', '#f4f3ff'),
        'solar': ('#0b090a', '#4c1dff', '#ff4f17', '#ffcb2e', '#fff8e6'),
        'acid': ('#07080a', '#1638f5', '#f02997', '#1ed760', '#f4f7ec'),
        'cobalt': ('#040a18', '#0d2b6b', '#1c56c4', '#69abff', '#eef6ff'),
        'phosphor': ('#040906', '#0b381e', '#17a354', '#69ff9f', '#e8fff0'),
        'cyberpunk': ('#090612', '#3d1066', '#d62898', '#00e5ff', '#f5fbff'),
        'pastel': ('#f7f4f9', '#dcd1eb', '#b7c7f0', '#a9dfd3', '#363342'),
    },
    'editor': {
        'nord': ('#2e3440', '#3b4252', '#5e81ac', '#88c0d0', '#eceff4'),
        'dracula': ('#282a36', '#44475a', '#6272a4', '#bd93f9', '#f8f8f2'),
        'catppuccin': ('#1e1e2e', '#313244', '#89b4fa', '#cba6f7', '#cdd6f4'),
        'monokai': ('#272822', '#49483e', '#a6e22e', '#f92672', '#f8f8f2'),
        'gruvbox': ('#282828', '#504945', '#d79921', '#fe8019', '#ebdbb2'),
        'solarized': ('#002b36', '#073642', '#268bd2', '#2aa198', '#fdf6e3'),
    },
}

PALETTES = {
    **PALETTE_GROUPS['editorial'],
    **PALETTE_GROUPS['graphic'],
    **PALETTE_GROUPS['editor'],
}

# Shared 5-stop procedural shader palettes matching engine/src/kit/shader-palettes.ts (21 palettes).
SHADER_PALETTES = {
    'thermal-violet': ('#1a1a1c', '#4d44c4', '#6aa0b0', '#5d851e', '#d2f5ea'),
    'thermal-lime': ('#1a1a1c', '#357a1c', '#e63c28', '#5e6cff', '#8cf2f6'),
    'thermal-prism': ('#1a1a1c', '#c9431e', '#269a57', '#2596f3', '#dcf6ff'),
    'wrapped-hyper': ('#080710', '#4321c8', '#ff2a85', '#1ed760', '#f7ff6b'),
    'wrapped-sunset': ('#120711', '#991862', '#ff3b30', '#ff9f1c', '#fff4d6'),
    'wrapped-cyan': ('#050a14', '#16347a', '#00d4ff', '#cdf564', '#f0fff4'),
    'wrapped-aura': ('#0d0816', '#5e35b1', '#ff5ea8', '#ff9966', '#ffefc4'),
    'wrapped-acid': ('#07080a', '#1638f5', '#f02997', '#1ed760', '#f4f7ec'),
    'wrapped-solar': ('#0b090a', '#4c1dff', '#ff4f17', '#ffcb2e', '#fff8e6'),
    'aurora': ('#0c1630', '#2563eb', '#8b5cf6', '#c4b5fd', '#e0f2fe'),
    'ember': ('#1c0c07', '#c2410c', '#f97316', '#fbbf24', '#fff7ed'),
    'cobalt': ('#040a18', '#0d2b6b', '#1c56c4', '#69abff', '#eef6ff'),
    'sky-cobalt': ('#071326', '#0369a1', '#38bdf8', '#93c5fd', '#f0f9ff'),
    'cyanotype': ('#061124', '#10346e', '#2d76d6', '#8ec7fa', '#f0f7ff'),
    'riso-vermilion': ('#140907', '#7a190e', '#e8481e', '#f5ac6e', '#fcf3e8'),
    'phosphor': ('#040906', '#0b381e', '#17a354', '#69ff9f', '#e8fff0'),
    'editorial-ink': ('#f4f1ea', '#d6cfc2', '#8f887b', '#383530', '#121110'),
    'wcag-cobalt': ('#0a0b0f', '#0529b2', '#5b92fd', '#e89906', '#fefcfd'),
    'wcag-amber': ('#0a0b0f', '#4d20c1', '#ae3b11', '#fc9e0b', '#f6fefe'),
    'wcag-teal': ('#0a0b0f', '#104d81', '#2f9ffa', '#fa950e', '#e9fdfe'),
    'wcag-paper': ('#f5f2eb', '#8f90fe', '#1c25c2', '#c34808', '#121217'),
}

# Studio palettes from engine/src/studio/model.ts (unified with taxonomy PALETTES).
STUDIO_PALETTES = {
    'original': (),
    'gray4': ('#000000', '#555555', '#aaaaaa', '#ffffff'),
    'gray8': ('#000000', '#242424', '#494949', '#6d6d6d', '#929292', '#b6b6b6', '#dbdbdb', '#ffffff'),
    'rgb8': ('#000000', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#ffffff'),
    'cyberpunk': PALETTES['cyberpunk'],
    'pastel': PALETTES['pastel'],
    'pastel-dark': ('#393448', '#a5b4d4', '#9ed9c6', '#e7aac1', '#f5e8be'),
    'mono': ('#080808', '#f2f2e8'),
    'asciify': PALETTES['asciify'],
    'asciify-gold': ('#080808', '#625b38', '#a19558', '#e8b900'),
    'gameboy': ('#0f380f', '#306230', '#8bac0f', '#9bbc0f'),
    'cga': ('#000000', '#55ffff', '#ff55ff', '#ffffff'),
    'pico8': (
        '#000000', '#1d2b53', '#7e2553', '#008751',
        '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8',
        '#ff004d', '#ffa300', '#ffec27', '#00e436',
        '#29adff', '#83769c', '#ff77a8', '#ffccaa',
    ),
    'c64': (
        '#000000', '#ffffff', '#880000', '#aaffee',
        '#cc44cc', '#00cc55', '#0000aa', '#eeee77',
        '#dd8855', '#664400', '#ff7777', '#333333',
        '#777777', '#aaff66', '#0088ff', '#bbbbbb',
    ),
    'amber': PALETTES['amber'],
    'ice': ('#081b29', '#25586e', '#69a6b3', '#d9ece7'),
    'risograph': PALETTES['risograph'],
    'riso-duo': ('#f4ebd0', '#f2594b', '#2853a5', '#29232e'),
    'sepia': PALETTES['sepia'],
    'nord': PALETTES['nord'],
    'dusk': ('#211b35', '#654271', '#c3788c', '#f5c9a3'),
    'forest': ('#101f1b', '#355747', '#87a16f', '#e4e3ba'),
    'ocean': ('#071b33', '#17577f', '#3fa7a4', '#d9efde'),
    'newsprint': ('#191919', '#666666', '#aaaaaa', '#eee9df'),
    'paper': PALETTES['paper'],
    'paper-dark': ('#121110', '#f4f1ea'),
    'cyanotype': PALETTES['cyanotype'],
    'vermilion': PALETTES['vermilion'],
    'custom': ('#0b0b0a', '#e6e3da'),
}


def _pcg32(v: int) -> int:
    s = (((v & 0xFFFFFFFF) * 747796405) + 2891336453) & 0xFFFFFFFF
    w = ((((s >> ((s >> 28) + 4)) ^ s) & 0xFFFFFFFF) * 277803737) & 0xFFFFFFFF
    return ((w >> 22) ^ w) & 0xFFFFFFFF


def noise(x: float, y: float) -> float:
    """Deterministic PCG32 white-noise hash in [0, 1)."""
    h = _pcg32((math.floor(x) & 0xFFFFFFFF) ^ _pcg32(math.floor(y) & 0xFFFFFFFF))
    return (h >> 8) / 16777216.0


def bayer(x: int, y: int, size: int) -> float:
    """Normalized Bayer ordered threshold in (-0.5, 0.5) for matrix `size` (2, 4, 8, 16)."""
    value = 0
    step = 1
    quad = ((0, 2), (3, 1))
    while step < size:
        a = math.floor(x / step) & 1
        b = math.floor(y / step) & 1
        value = value * 4 + quad[b][a]
        step *= 2
    return (value + 0.5) / (size * size) - 0.5


_ORDERED_TABLES = {
    size: tuple(bayer(i % size, i // size, size) for i in range(size * size))
    for size in (2, 4, 8, 16)
}

_SRGB_TO_LINEAR = tuple(
    (c / 12.92 if c <= 0.04045 else js_pow((c + 0.055) / 1.055, 2.4)) * 255.0
    for c in (i / 255.0 for i in range(256))
)
_CUBE_SRGB = (0, 51, 102, 153, 204, 255)
_CUBE_LINEAR = tuple(_SRGB_TO_LINEAR[v] for v in _CUBE_SRGB)
_INV_255 = 1.0 / 255.0
_INV_BN_LEN = 1.0 / len(BLUE_NOISE_RANKS)

_RIEMERSMA_SIZE = 16


def _build_riemersma_weights():
    ratio = 1.0 / 16.0
    w = [js_pow(ratio, i / (_RIEMERSMA_SIZE - 1)) for i in range(_RIEMERSMA_SIZE)]
    s = sum(w)
    return tuple(v / s for v in w)


_RIEMERSMA_WEIGHTS = _build_riemersma_weights()

_KERNELS = {
    'floyd-steinberg': (
        (1, 0, 7 / 16),
        (-1, 1, 3 / 16),
        (0, 1, 5 / 16),
        (1, 1, 1 / 16),
    ),
    'atkinson': (
        (1, 0, 0.125),
        (2, 0, 0.125),
        (-1, 1, 0.125),
        (0, 1, 0.125),
        (1, 1, 0.125),
        (0, 2, 0.125),
    ),
    'stucki': (
        (1, 0, 8 / 42),
        (2, 0, 4 / 42),
        (-2, 1, 2 / 42),
        (-1, 1, 4 / 42),
        (0, 1, 8 / 42),
        (1, 1, 4 / 42),
        (2, 1, 2 / 42),
        (-2, 2, 1 / 42),
        (-1, 2, 2 / 42),
        (0, 2, 4 / 42),
        (1, 2, 2 / 42),
        (2, 2, 1 / 42),
    ),
    'sierra': (
        (1, 0, 5 / 32),
        (2, 0, 3 / 32),
        (-2, 1, 2 / 32),
        (-1, 1, 4 / 32),
        (0, 1, 5 / 32),
        (1, 1, 4 / 32),
        (2, 1, 2 / 32),
        (-1, 2, 2 / 32),
        (0, 2, 3 / 32),
        (1, 2, 2 / 32),
    ),
    'sierra-lite': (
        (1, 0, 0.5),
        (-1, 1, 0.25),
        (0, 1, 0.25),
    ),
    'burkes': (
        (1, 0, 8 / 32),
        (2, 0, 4 / 32),
        (-2, 1, 2 / 32),
        (-1, 1, 4 / 32),
        (0, 1, 8 / 32),
        (1, 1, 4 / 32),
        (2, 1, 2 / 32),
    ),
    'jarvis': (
        (1, 0, 7 / 48),
        (2, 0, 5 / 48),
        (-2, 1, 3 / 48),
        (-1, 1, 5 / 48),
        (0, 1, 7 / 48),
        (1, 1, 5 / 48),
        (2, 1, 3 / 48),
        (-2, 2, 1 / 48),
        (-1, 2, 3 / 48),
        (0, 2, 5 / 48),
        (1, 2, 3 / 48),
        (2, 2, 1 / 48),
    ),
}

_HALFTONE_LUT = tuple(
    math.hypot(x - 2.5, y - 2.5) / 3.54 - 0.5
    for y in range(6) for x in range(6)
)


def _clamp_u8(v: float) -> int:
    if v <= 0:
        return 0
    if v >= 255:
        return 255
    return int(v)


def _srgb_to_linear_255(v: float) -> float:
    if v <= 0:
        return 0.0
    if v >= 255:
        return 255.0
    idx = int(v)
    if idx >= 255:
        return 255.0
    return _SRGB_TO_LINEAR[idx] + (_SRGB_TO_LINEAR[idx + 1] - _SRGB_TO_LINEAR[idx]) * (v - idx)


def _nearest_cube_linear(v: float) -> int:
    best = 0
    best_dist = abs(v - _CUBE_LINEAR[0])
    for i in range(1, 6):
        d = abs(v - _CUBE_LINEAR[i])
        if d < best_dist:
            best_dist = d
            best = i
    return best


def _blue_noise_cube_linear(v: float, step: float) -> int:
    if v <= _CUBE_LINEAR[0]:
        return 0
    if v >= _CUBE_LINEAR[5]:
        return 5
    lo = 0
    while lo < 4 and _CUBE_LINEAR[lo + 1] <= v:
        lo += 1
    span = _CUBE_LINEAR[lo + 1] - _CUBE_LINEAR[lo]
    frac = (v - _CUBE_LINEAR[lo]) / span if span > 0 else 0.0
    return lo + 1 if frac >= step else lo


_HEX_COLOR_RE = re.compile(r'^#([0-9a-f]{3}|[0-9a-f]{6})$', re.IGNORECASE)


def _parse_hex(color: str) -> tuple:
    s = color.strip()
    if s.startswith('#'):
        s = s[1:]
    if len(s) == 3:
        s = s[0] * 2 + s[1] * 2 + s[2] * 2
    if len(s) < 6:
        raise ValueError(f'Invalid hex color {color!r}')
    return int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)


def _parse_hex_opt(color: str) -> Optional[tuple]:
    m = _HEX_COLOR_RE.match(color.strip())
    if not m:
        return None
    h = m.group(1)
    if len(h) == 3:
        h = h[0] * 2 + h[1] * 2 + h[2] * 2
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _to_hex_rgb(r: float, g: float, b: float) -> str:
    return '#' + ''.join(f'{max(0, min(255, js_round(v))):02x}' for v in (r, g, b))


def single_color_to_five_stops(color: str) -> Optional[tuple]:
    """Expands a single `#rgb` / `#rrggbb` brand hex color into a 5-stop darkroom ramp
    (deep ground -> shadow -> midtone -> brand ink -> luminous highlight)."""
    if not isinstance(color, str):
        return None
    rgb = _parse_hex_opt(color)
    if rgb is None:
        return None
    r, g, b = rgb
    return (
        _to_hex_rgb(r * 0.06 + 6, g * 0.06 + 7, b * 0.06 + 10),
        _to_hex_rgb(r * 0.34, g * 0.34, b * 0.34),
        _to_hex_rgb(r * 0.76, g * 0.76, b * 0.76),
        _to_hex_rgb(r, g, b),
        _to_hex_rgb(r + (255 - r) * 0.74, g + (255 - g) * 0.74, b + (255 - b) * 0.74),
    )


def _to_five_stops(stops: Sequence[str]) -> tuple:
    n = len(stops)
    if n == 5:
        return tuple(stops)
    if n > 5:
        return tuple(stops[js_round((i / 4) * (n - 1))] for i in range(5))
    parsed = [_parse_hex_opt(s) for s in stops]
    if any(c is None for c in parsed):
        return tuple(stops[js_round((i / 4) * (n - 1))] for i in range(5))
    out = []
    for i in range(5):
        pos = (i / 4) * (n - 1)
        lo = math.floor(pos)
        hi = min(n - 1, math.ceil(pos))
        t = pos - lo
        a, b = parsed[lo], parsed[hi]
        out.append(_to_hex_rgb(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t))
    return tuple(out)


def _named_shader_palette_stops(name: str) -> Optional[tuple]:
    if name in PALETTES:
        return PALETTES[name]
    low = name.lower()
    if low in PALETTES:
        return PALETTES[low]
    if name in SHADER_PALETTES:
        return SHADER_PALETTES[name]
    if low in SHADER_PALETTES:
        return SHADER_PALETTES[low]
    if name in STUDIO_PALETTES:
        stops = STUDIO_PALETTES[name]
        return stops if len(stops) >= 2 else None
    if low in STUDIO_PALETTES:
        stops = STUDIO_PALETTES[low]
        return stops if len(stops) >= 2 else None
    return None


def resolve_shader_palette(palette: Any) -> Optional[tuple]:
    """Resolves a named palette (`PALETTES` -> `SHADER_PALETTES` -> `STUDIO_PALETTES`, sampled/interpolated
    to 5 stops) or multi-stop hex list (2-6 stops) to a tuple of hex strings, or None when invalid / single color."""
    if isinstance(palette, str):
        stops = _named_shader_palette_stops(palette.strip())
        return _to_five_stops(stops) if stops is not None else None
    if isinstance(palette, (list, tuple)) and len(palette) >= 2:
        clean = tuple(c.strip() for c in palette if isinstance(c, str) and c.strip())[:6]
        return clean if len(clean) >= 2 else None
    return None


def resolve_palette(palette: Any, colors: Optional[Sequence[str]] = None) -> tuple:
    """Resolve a palette name (`PALETTES` -> `SHADER_PALETTES` -> `STUDIO_PALETTES`), single `#hex` (expanded to
    a 5-stop darkroom ramp), comma-separated hex string, or hex list to a tuple of hex color strings."""
    if palette == 'custom' and colors is not None:
        if len(colors) == 1 and isinstance(colors[0], str):
            expanded = single_color_to_five_stops(colors[0])
            if expanded is not None:
                return expanded
        return tuple(colors)
    if isinstance(palette, (list, tuple)):
        if len(palette) == 1 and isinstance(palette[0], str):
            expanded = single_color_to_five_stops(palette[0])
            if expanded is not None:
                return expanded
        return tuple(palette)
    if isinstance(palette, str):
        p = palette.strip()
        if ',' in p or p.startswith('#'):
            parts = [part.strip() for part in p.split(',') if part.strip()]
            if len(parts) == 1:
                expanded = single_color_to_five_stops(parts[0])
                if expanded is not None:
                    return expanded
            return tuple(parts)
        low = p.lower()
        if p in PALETTES:
            return PALETTES[p]
        if low in PALETTES:
            return PALETTES[low]
        if p in SHADER_PALETTES:
            return SHADER_PALETTES[p]
        if low in SHADER_PALETTES:
            return SHADER_PALETTES[low]
        if p in STUDIO_PALETTES:
            return STUDIO_PALETTES[p]
        if low in STUDIO_PALETTES:
            return STUDIO_PALETTES[low]
    if colors is not None:
        if len(colors) == 1 and isinstance(colors[0], str):
            expanded = single_color_to_five_stops(colors[0])
            if expanded is not None:
                return expanded
        return tuple(colors)
    return STUDIO_PALETTES['mono']


def resolve_dither_algorithm(algorithm: str) -> str:
    """Normalize a dither algorithm name (including legacy aliases) to its canonical ID."""
    a = (algorithm or 'none').strip().lower()
    if a in DITHER_ALIASES:
        return DITHER_ALIASES[a]
    return a


def _f32(n: int) -> array:
    return array('f', bytes(4 * n))


def _lin_to_oklab(lr: float, lg: float, lb: float):
    l = js_cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
    m = js_cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
    s = js_cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
    return (
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    )


def _dither_rgba_inplace(
    data: bytearray,
    width: int,
    height: int,
    algorithm: str,
    palette_hex: Sequence[str],
    amount: float,
    threshold: float,
    color_space: str,
    linear: bool,
    serpentine: bool,
    motion: str,
    speed: float,
    direction: float,
    time: float,
) -> None:
    algorithm = resolve_dither_algorithm(algorithm)
    blue_noise = algorithm == 'blue-noise'
    riemersma = algorithm == 'riemersma'
    ordered_size = int(algorithm[5:]) if algorithm.startswith('bayer') and algorithm[5:].isdigit() else 0
    ordered = _ORDERED_TABLES.get(ordered_size)
    ordered_mask = ordered_size - 1
    luminance_mapping = color_space == 'luminance'
    oklab_mapping = color_space == 'oklab'
    cs_mode = 2 if oklab_mapping else 1 if luminance_mapping else 0

    pal_len = len(palette_hex)
    pal_srgb_r = [0] * pal_len
    pal_srgb_g = [0] * pal_len
    pal_srgb_b = [0] * pal_len
    pal_work_r = [0.0] * pal_len
    pal_work_g = [0.0] * pal_len
    pal_work_b = [0.0] * pal_len
    pal_luma = [0.0] * pal_len
    pal_lab_l = [0.0] * pal_len if oklab_mapping else None
    pal_lab_a = [0.0] * pal_len if oklab_mapping else None
    pal_lab_b = [0.0] * pal_len if oklab_mapping else None

    wr = 0.2126 if linear else 0.299
    wg = 0.7152 if linear else 0.587
    wb = 0.0722 if linear else 0.114
    srgb_lin = _SRGB_TO_LINEAR

    for i, hx in enumerate(palette_hex):
        sr, sg, sb = _parse_hex(hx)
        pal_srgb_r[i] = sr
        pal_srgb_g[i] = sg
        pal_srgb_b[i] = sb
        lr = srgb_lin[sr]
        lg = srgb_lin[sg]
        lb = srgb_lin[sb]
        pwr = lr if linear else float(sr)
        pwg = lg if linear else float(sg)
        pwb = lb if linear else float(sb)
        pal_work_r[i] = pwr
        pal_work_g[i] = pwg
        pal_work_b[i] = pwb
        pal_luma[i] = pwr * wr + pwg * wg + pwb * wb
        if oklab_mapping:
            lab_l, lab_a, lab_b = _lin_to_oklab(lr * _INV_255, lg * _INV_255, lb * _INV_255)
            pal_lab_l[i] = lab_l
            pal_lab_a[i] = lab_a
            pal_lab_b[i] = lab_b

    kernel = _KERNELS.get(algorithm)
    shift = time * speed * 3.0 if motion == 'drift' else 0.0
    rad = direction * math.pi / 180.0
    dx = js_round(math.cos(rad) * shift)
    dy = js_round(math.sin(rad) * shift)
    phase = math.sin(time * speed * 2.0) * 0.15 if motion == 'shimmer' else 0.0
    base_offset = (phase + (0.5 - threshold)) * 128.0

    def pick_color(r: float, g: float, b: float, blue_threshold: float, bn_rgb: tuple):
        if pal_len == 0:
            if linear:
                if blue_noise:
                    sr_t = max(0.0, min(1.0, 0.5 + (bn_rgb[0] - 0.5) * amount))
                    sg_t = max(0.0, min(1.0, 0.5 + (bn_rgb[1] - 0.5) * amount))
                    sb_t = max(0.0, min(1.0, 0.5 + (bn_rgb[2] - 0.5) * amount))
                    ir = _blue_noise_cube_linear(r, sr_t)
                    ig = _blue_noise_cube_linear(g, sg_t)
                    ib = _blue_noise_cube_linear(b, sb_t)
                else:
                    ir = _nearest_cube_linear(r)
                    ig = _nearest_cube_linear(g)
                    ib = _nearest_cube_linear(b)
                return _CUBE_SRGB[ir], _CUBE_SRGB[ig], _CUBE_SRGB[ib], _CUBE_LINEAR[ir], _CUBE_LINEAR[ig], _CUBE_LINEAR[ib]
            if blue_noise:
                sr_t = max(0.0, min(1.0, 0.5 + (bn_rgb[0] - 0.5) * amount))
                sg_t = max(0.0, min(1.0, 0.5 + (bn_rgb[1] - 0.5) * amount))
                sb_t = max(0.0, min(1.0, 0.5 + (bn_rgb[2] - 0.5) * amount))
                vr = math.floor(r / 51.0 + 1.0 - sr_t) * 51
                vg = math.floor(g / 51.0 + 1.0 - sg_t) * 51
                vb = math.floor(b / 51.0 + 1.0 - sb_t) * 51
            else:
                vr = js_round(r / 51.0) * 51
                vg = js_round(g / 51.0) * 51
                vb = js_round(b / 51.0) * 51
            return _clamp_u8(vr), _clamp_u8(vg), _clamp_u8(vb), float(vr), float(vg), float(vb)

        best = math.inf
        second = math.inf
        best_idx = 0
        second_idx = 0

        if cs_mode == 0:
            for pi in range(pal_len):
                dr = r - pal_work_r[pi]
                dg = g - pal_work_g[pi]
                db = b - pal_work_b[pi]
                d = dr * dr * wr + dg * dg * wg + db * db * wb
                if d < best:
                    if blue_noise:
                        second, second_idx = best, best_idx
                    best, best_idx = d, pi
                elif blue_noise and d < second:
                    second, second_idx = d, pi
            chosen = best_idx
            if blue_noise and amount > 0 and second < math.inf:
                br, bg_, bb = pal_work_r[best_idx], pal_work_g[best_idx], pal_work_b[best_idx]
                dr = pal_work_r[second_idx] - br
                dg = pal_work_g[second_idx] - bg_
                db = pal_work_b[second_idx] - bb
                denom = dr * dr * wr + dg * dg * wg + db * db * wb
                proj = (r - br) * dr * wr + (g - bg_) * dg * wg + (b - bb) * db * wb
                mix = max(0.0, min(1.0, (proj / denom) * amount)) if denom else 0.0
                if blue_threshold < mix:
                    chosen = second_idx
            return (pal_srgb_r[chosen], pal_srgb_g[chosen], pal_srgb_b[chosen],
                    pal_work_r[chosen], pal_work_g[chosen], pal_work_b[chosen])

        if cs_mode == 1:
            tone = r * wr + g * wg + b * wb
            for pi in range(pal_len):
                dt = tone - pal_luma[pi]
                d = dt * dt
                if d < best:
                    if blue_noise:
                        second, second_idx = best, best_idx
                    best, best_idx = d, pi
                elif blue_noise and d < second:
                    second, second_idx = d, pi
            chosen = best_idx
            if blue_noise and amount > 0 and second < math.inf:
                dl = pal_luma[second_idx] - pal_luma[best_idx]
                denom = dl * dl
                proj = (tone - pal_luma[best_idx]) * dl
                mix = max(0.0, min(1.0, (proj / denom) * amount)) if denom else 0.0
                if blue_threshold < mix:
                    chosen = second_idx
            return (pal_srgb_r[chosen], pal_srgb_g[chosen], pal_srgb_b[chosen],
                    pal_work_r[chosen], pal_work_g[chosen], pal_work_b[chosen])

        # cs_mode == 2 (OKLab)
        lr0 = r if linear else _srgb_to_linear_255(r)
        lg0 = g if linear else _srgb_to_linear_255(g)
        lb0 = b if linear else _srgb_to_linear_255(b)
        lr = lr0 * _INV_255 if lr0 > 0 else 0.0
        lg = lg0 * _INV_255 if lg0 > 0 else 0.0
        lb = lb0 * _INV_255 if lb0 > 0 else 0.0
        lab_l, lab_a, lab_b = _lin_to_oklab(lr, lg, lb)
        p_l, p_a, p_b = pal_lab_l, pal_lab_a, pal_lab_b
        for pi in range(pal_len):
            dl = lab_l - p_l[pi]
            da = lab_a - p_a[pi]
            db = lab_b - p_b[pi]
            d = dl * dl + da * da + db * db
            if d < best:
                if blue_noise:
                    second, second_idx = best, best_idx
                best, best_idx = d, pi
            elif blue_noise and d < second:
                second, second_idx = d, pi
        chosen = best_idx
        if blue_noise and amount > 0 and second < math.inf:
            p0l, p0a, p0b = p_l[best_idx], p_a[best_idx], p_b[best_idx]
            dl = p_l[second_idx] - p0l
            da = p_a[second_idx] - p0a
            db = p_b[second_idx] - p0b
            denom = dl * dl + da * da + db * db
            proj = (lab_l - p0l) * dl + (lab_a - p0a) * da + (lab_b - p0b) * db
            mix = max(0.0, min(1.0, (proj / denom) * amount)) if denom else 0.0
            if blue_threshold < mix:
                chosen = second_idx
        return (pal_srgb_r[chosen], pal_srgb_g[chosen], pal_srgb_b[chosen],
                pal_work_r[chosen], pal_work_g[chosen], pal_work_b[chosen])

    # --- Riemersma (Hilbert-curve) ---
    if riemersma:
        side = 1
        max_dim = max(width, height)
        while side < max_dim:
            side <<= 1
        total = side * side
        hist_r = [0.0] * _RIEMERSMA_SIZE
        hist_g = [0.0] * _RIEMERSMA_SIZE
        hist_b = [0.0] * _RIEMERSMA_SIZE
        head = 0
        rw = _RIEMERSMA_WEIGHTS
        zero_bn = (0.0, 0.0, 0.0)
        for d in range(total):
            t = d
            x = y = 0
            s = 1
            while s < side:
                rx = 1 & (t >> 1)
                ry = 1 & (t ^ rx)
                if ry == 0:
                    if rx == 1:
                        x = s - 1 - x
                        y = s - 1 - y
                    x, y = y, x
                x += s * rx
                y += s * ry
                t >>= 2
                s <<= 1
            if x >= width or y >= height:
                continue
            i = (y * width + x) * 4
            if data[i + 3] == 0:
                continue
            er = eg = eb = 0.0
            for k in range(_RIEMERSMA_SIZE):
                idx = (head - 1 - k) & 15
                w = rw[k]
                er += hist_r[idx] * w
                eg += hist_g[idx] * w
                eb += hist_b[idx] * w
            src_r = srgb_lin[data[i]] if linear else float(data[i])
            src_g = srgb_lin[data[i + 1]] if linear else float(data[i + 1])
            src_b = srgb_lin[data[i + 2]] if linear else float(data[i + 2])
            r = src_r + base_offset + er * amount
            g = src_g + base_offset + eg * amount
            b = src_b + base_offset + eb * amount
            sr, sg, sb, w_r, w_g, w_b = pick_color(r, g, b, 0.0, zero_bn)
            data[i] = sr
            data[i + 1] = sg
            data[i + 2] = sb
            hist_r[head] = r - w_r
            hist_g[head] = g - w_g
            hist_b[head] = b - w_b
            head = (head + 1) & 15
        return

    # --- Error-diffusion kernels ---
    if kernel is not None:
        row_stride = width * 3
        errors = _f32(row_stride * 3)
        scaled_kernel = tuple((kdx, kdy, kw * amount) for kdx, kdy, kw in kernel)
        zero_bn = (0.0, 0.0, 0.0)
        for y in range(height):
            reverse = serpentine and ((y & 1) == 1)
            direction_x = -1 if reverse else 1
            x_range = range(width - 1, -1, -1) if reverse else range(width)
            row0 = (y % 3) * row_stride
            row1 = ((y + 1) % 3) * row_stride
            row2 = ((y + 2) % 3) * row_stride
            has_y1 = y + 1 < height
            has_y2 = y + 2 < height
            row_base = y * width
            for x in x_range:
                i = (row_base + x) * 4
                ex = row0 + x * 3
                if data[i + 3] == 0:
                    errors[ex] = 0.0
                    errors[ex + 1] = 0.0
                    errors[ex + 2] = 0.0
                    continue
                r = (srgb_lin[data[i]] if linear else float(data[i])) + base_offset + errors[ex]
                g = (srgb_lin[data[i + 1]] if linear else float(data[i + 1])) + base_offset + errors[ex + 1]
                b = (srgb_lin[data[i + 2]] if linear else float(data[i + 2])) + base_offset + errors[ex + 2]
                errors[ex] = 0.0
                errors[ex + 1] = 0.0
                errors[ex + 2] = 0.0
                sr, sg, sb, w_r, w_g, w_b = pick_color(r, g, b, 0.0, zero_bn)
                data[i] = sr
                data[i + 1] = sg
                data[i + 2] = sb
                er = r - w_r
                eg = g - w_g
                eb = b - w_b
                for kdx, kdy, kw in scaled_kernel:
                    nx = x + kdx * direction_x
                    if nx < 0 or nx >= width:
                        continue
                    if kdy == 0:
                        r_off = row0
                    elif kdy == 1:
                        if not has_y1:
                            continue
                        r_off = row1
                    else:
                        if not has_y2:
                            continue
                        r_off = row2
                    j = r_off + nx * 3
                    errors[j] += er * kw
                    errors[j + 1] += eg * kw
                    errors[j + 2] += eb * kw
        return

    # --- Ordered, blue-noise, halftone, lines, radial, noise, none ---
    scale_amt = amount * 128.0
    half_w = width * 0.5
    half_h = height * 0.5
    ranks = BLUE_NOISE_RANKS
    ht_lut = _HALFTONE_LUT
    zero_bn = (0.0, 0.0, 0.0)

    for y in range(height):
        bn_row = ((y - dy) & BLUE_NOISE_MASK) * BLUE_NOISE_SIZE
        ord_row = ((y - dy) & ordered_mask) * ordered_size if ordered is not None else 0
        ht_row = ((y - dy) % 6) * 6 if algorithm == 'halftone' else 0
        line_pat = ((y - dy) % 4) / 3.0 - 0.5 if algorithm == 'lines' else 0.0
        ry = y - half_h
        i = y * width * 4
        for x in range(width):
            if data[i + 3] == 0:
                i += 4
                continue
            blue_threshold = 0.0
            bn_rgb = zero_bn
            if blue_noise:
                if pal_len == 0:
                    bn_rgb = blue_noise_rgb_at(x - dx, y - dy)
                    blue_threshold = bn_rgb[0]
                else:
                    blue_threshold = (ranks[bn_row + ((x - dx) & BLUE_NOISE_MASK)] + 0.5) * _INV_BN_LEN
            offset = base_offset
            if ordered is not None:
                offset = ordered[ord_row + ((x - dx) & ordered_mask)] * scale_amt + base_offset
            elif algorithm == 'noise':
                offset = (noise(x - dx, y - dy) - 0.5) * scale_amt + base_offset
            elif algorithm == 'lines':
                offset = line_pat * scale_amt + base_offset
            elif algorithm == 'vertical-lines':
                offset = (((x - dx) % 4) / 3.0 - 0.5) * scale_amt + base_offset
            elif algorithm == 'diagonal-lines':
                offset = (((x - dx + y - dy) % 4) / 3.0 - 0.5) * scale_amt + base_offset
            elif algorithm == 'radial':
                d_rad = math.hypot(x - half_w, ry) - shift
                offset = (((math.fmod(d_rad, 6.0) + 6.0) % 6.0) / 6.0 - 0.5) * scale_amt + base_offset
            elif algorithm == 'halftone':
                offset = ht_lut[ht_row + ((x - dx) % 6)] * scale_amt + base_offset

            r = (srgb_lin[data[i]] if linear else float(data[i])) + offset
            g = (srgb_lin[data[i + 1]] if linear else float(data[i + 1])) + offset
            b = (srgb_lin[data[i + 2]] if linear else float(data[i + 2])) + offset
            sr, sg, sb, _, _, _ = pick_color(r, g, b, blue_threshold, bn_rgb)
            data[i] = sr
            data[i + 1] = sg
            data[i + 2] = sb
            i += 4


def _to_rgba_bytearray(data: Any, width: int, height: int, channels: int) -> bytearray:
    if isinstance(data, bytearray) and channels == 4:
        return data
    if isinstance(data, (bytes, bytearray)):
        raw = data
    else:
        raw = bytes(to_uint8(v) for v in data)
    if channels == 4:
        return bytearray(raw[:width * height * 4])
    n = width * height
    out = bytearray(n * 4)
    if channels == 3:
        for i in range(n):
            si, di = i * 3, i * 4
            out[di] = raw[si]
            out[di + 1] = raw[si + 1]
            out[di + 2] = raw[si + 2]
            out[di + 3] = 255
    elif channels == 1:
        for i in range(n):
            v = raw[i]
            di = i * 4
            out[di] = v
            out[di + 1] = v
            out[di + 2] = v
            out[di + 3] = 255
    else:
        raise ValueError(f'Unsupported channel count {channels!r}; expected 1, 3 or 4.')
    return out


def dither_pixels(
    pixels: Any,
    width: Optional[int] = None,
    height: Optional[int] = None,
    *,
    algorithm: str = 'floyd-steinberg',
    palette: Any = 'mono',
    colors: Optional[Sequence[str]] = None,
    amount: float = 1.0,
    threshold: float = 0.5,
    color_space: str = 'oklab',
    linear: bool = True,
    serpentine: bool = True,
    motion: str = 'none',
    speed: float = 1.0,
    direction: float = 45.0,
    time: float = 0.0,
    options: Optional[dict] = None,
) -> Any:
    """Perceptual OKLab / linear-light / sRGB palette quantization and dithering across all 19 Studio engines.

    Accepts either:
    - A pixels dict/object ``{'data', 'width', 'height', 'channels'}`` -> returns a new RGBA pixels dict.
    - Raw RGBA ``bytearray`` (mutated in-place and returned) or ``bytes``/sequence with ``width`` and ``height`` -> returns ``bytes`` (or the mutated ``bytearray``).

    Supports all 19 engines in ``DITHER_ALGORITHMS``, all palettes in ``PALETTES`` and ``STUDIO_PALETTES``,
    or custom hex lists (e.g. ``palette=['#000000', '#ff6a3d', '#ffffff']``).
    """
    if options is not None:
        algorithm = options.get('algorithm', algorithm)
        palette = options.get('palette', palette)
        if 'colors' in options:
            colors = options['colors']
        amount = options.get('amount', amount)
        threshold = options.get('threshold', threshold)
        color_space = options.get('colorSpace', options.get('color_space', 'rgb'))
        linear = bool(options.get('linear', False))
        serpentine = bool(options.get('serpentine', False))
        motion = options.get('motion', motion)
        speed = options.get('speed', speed)
        direction = options.get('direction', direction)
        time = options.get('time', time)

    is_pixel_obj = isinstance(pixels, dict) or (hasattr(pixels, 'data') and hasattr(pixels, 'width') and hasattr(pixels, 'height'))
    if is_pixel_obj:
        w = int(pixels['width'] if isinstance(pixels, dict) else pixels.width)
        h = int(pixels['height'] if isinstance(pixels, dict) else pixels.height)
        ch = int((pixels.get('channels') if isinstance(pixels, dict) else getattr(pixels, 'channels', 4)) or 4)
        src_data = pixels['data'] if isinstance(pixels, dict) else pixels.data
        if not (w > 0 and h > 0) or src_data is None or len(src_data) < w * h * ch:
            raise ValueError('dither_pixels needs width x height x channels pixel values.')
        buf = bytearray(src_data[:w * h * 4]) if ch == 4 and isinstance(src_data, (bytes, bytearray)) else _to_rgba_bytearray(src_data, w, h, ch)
        pal_hex = resolve_palette(palette, colors)
        _dither_rgba_inplace(buf, w, h, algorithm, pal_hex, float(amount), float(threshold), color_space,
                             bool(linear), bool(serpentine), motion, float(speed), float(direction), float(time))
        return {'data': bytes(buf), 'width': w, 'height': h, 'channels': 4}

    if width is None or height is None or width <= 0 or height <= 0:
        raise ValueError('dither_pixels needs positive width and height when passing raw pixel bytes.')
    w, h = int(width), int(height)
    in_place = isinstance(pixels, bytearray)
    buf = pixels if in_place else _to_rgba_bytearray(pixels, w, h, 4)
    if len(buf) < w * h * 4:
        raise ValueError('dither_pixels needs width x height x 4 RGBA bytes.')
    pal_hex = resolve_palette(palette, colors)
    _dither_rgba_inplace(buf, w, h, algorithm, pal_hex, float(amount), float(threshold), color_space,
                         bool(linear), bool(serpentine), motion, float(speed), float(direction), float(time))
    return buf if in_place else bytes(buf)


__all__ = (
    'BLUE_NOISE_MASK',
    'BLUE_NOISE_RANKS',
    'BLUE_NOISE_SIZE',
    'DITHER_ALGORITHMS',
    'DITHER_ALIASES',
    'PALETTES',
    'PALETTE_GROUPS',
    'SHADER_PALETTES',
    'STUDIO_DITHER_SET',
    'STUDIO_PALETTES',
    'bayer',
    'blue_noise_at',
    'blue_noise_rgb_at',
    'dither_pixels',
    'noise',
    'resolve_dither_algorithm',
    'resolve_palette',
    'resolve_shader_palette',
    'single_color_to_five_stops',
)
