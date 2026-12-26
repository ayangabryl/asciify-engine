# Port of engine/src/headless/frame-render.ts, engine/src/kit/backgrounds/{cpu-scenes,estuary-sim,capillary-sim,shockwave-sim}.ts,
# and engine/src/surface/{fluid-field,surface-tap}.ts.
#
# Pure-Python, zero-dependency deterministic headless frame renderer for all 25 curated Asciify backgrounds,
# all 11 unified surface finishes, all palettes (PALETTES / SHADER_PALETTES / STUDIO_PALETTES / #hex),
# 4 cell marks ('glyph', 'dot', 'braille', 'octant'), and 19 OKLab dither engines.
import math
import re
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple, Union

from .._js import js_round
from .blocks import BRAILLE_MAP, OCTANT_MAP
from .dither import (
    DITHER_ALGORITHMS,
    PALETTES,
    SHADER_PALETTES,
    STUDIO_PALETTES,
    bayer,
    dither_pixels,
    resolve_dither_algorithm,
    resolve_shader_palette,
    single_color_to_five_stops,
)
from .format import grid_to_ansi, grid_to_html, grid_to_svg, grid_to_text
from .grid import CHARACTER_SETS, AsciiGrid, is_wide_charset, resolve_charset
from .raster import encode_gif, encode_png, rasterize_grid

RgbTuple = Tuple[int, int, int]

BACKGROUND_GROUPS: Dict[str, Tuple[str, ...]] = {
    'shaders': ('shaderArcs', 'shaderThermal', 'shaderPrism', 'shaderRibbon', 'shaderTopo', 'shaderZine', 'shaderGrain'),
    'atmospheric': ('halo', 'swell', 'drift', 'caustics', 'contour', 'mesh', 'constellation', 'cascade'),
    'editorial': ('topographic', 'ribbon', 'zine', 'interference', 'wordField'),
    'simulation': ('fluid', 'ripple', 'estuary', 'capillary', 'shockwave'),
}

# All 25 curated background preset IDs matching JS BACKGROUND_FRAME_PRESETS.
BACKGROUND_FRAME_PRESETS: Tuple[str, ...] = (
    *BACKGROUND_GROUPS['shaders'],
    *BACKGROUND_GROUPS['atmospheric'],
    *BACKGROUND_GROUPS['editorial'],
    *BACKGROUND_GROUPS['simulation'],
)

# All 11 unified surface finishes matching FIELD_SURFACES.
BACKGROUND_FRAME_FINISHES: Tuple[str, ...] = (
    'plain',
    'ascii',
    'hybrid',
    'grain',
    'gradient',
    'bayer',
    'halftone',
    'mercury',
    'prism',
    'foil',
    'silk',
)

_SCATTER_LETTERS = ' abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
_SIM_RAMP = ' .:-=+*#'
_SHADER_CHARSET = ' .·:-=+*#%@'
_DOT_GRID_CHARSET = ' ·∙•●'
_FLUID_CHARSET = ' .:+-=xICA$FY#@'
_FLUID_CONTRAST = (259.0 * (0.1 * 255.0 + 255.0)) / (255.0 * (259.0 - 0.1 * 255.0))

# All 23 unified GPU/field marks matching JS FIELD_MARKS in engine/src/field/field-model.ts.
_MARK_CHARSETS: Dict[str, str] = {
    'dot': _DOT_GRID_CHARSET,
    'pixel': ' ░▒▓█',
    'mosaic': ' ▫▪▣■',
    'lego': ' ·∘○◎◉●',
    'voxel': ' ░▒▓▟█',
    'disco': ' ·✧✦❖◆',
    'dither': ' █',
    'hex': ' ·∘⬡⬢',
    'led': ' ·∙•●',
    'cmyk': ' ·∘○◉●',
    'stipple': ' ·.:;∵∴',
    'engraving': ' ·-─═━',
    'crosshatch': ' ·-/+╳#',
    'woodblock': ' ░▒▓▀█',
    'risograph': ' ·∙•◉●',
    'pointillism': ' ·•◦●',
    'inlay': ' ·▫▪▣█',
    'tick': ' ·╵│┃',
    'bayer': ' ·▪■',
    'blue-noise': ' █',
}
_SQUARE_MARKS = frozenset({
    'dot', 'pixel', 'mosaic', 'lego', 'voxel', 'disco', 'dither', 'hex', 'led', 'cmyk',
    'stipple', 'engraving', 'crosshatch', 'woodblock', 'risograph', 'pointillism', 'bayer', 'blue-noise',
})
BACKGROUND_FRAME_MARKS: Tuple[str, ...] = ('glyph', 'braille', 'octant', *_MARK_CHARSETS.keys())

_TAU = 6.2831853
_C45 = math.sqrt(0.5)
_GOLD_DEEP: RgbTuple = (92, 61, 20)
_GOLD_RICH: RgbTuple = (230, 184, 87)
_GOLD_HOT: RgbTuple = (255, 242, 194)
_FOIL_PAPER: RgbTuple = (13, 12, 11)
_HEX_RE = re.compile(r'^#([0-9a-f]{3}|[0-9a-f]{6})$', re.IGNORECASE)


@dataclass(frozen=True)
class _PresetSpec:
    id: str
    kind: str  # 'scene' | 'fluid' | 'estuary' | 'capillary' | 'shockwave'
    palette: str
    finish: str
    speed: float
    charset: str
    scene: Optional[str] = None
    mark: Optional[str] = None
    glyph_order: Optional[str] = None
    is_shader: bool = False
    contrast: Optional[float] = None
    brightness: Optional[float] = None
    scale: float = 1.0


_PRESET_SPECS: Dict[str, _PresetSpec] = {
    # Shaders (7)
    'shaderArcs': _PresetSpec('shaderArcs', 'scene', 'thermal-violet', 'grain', 1.0, _SHADER_CHARSET, scene='arcs', is_shader=True),
    'shaderThermal': _PresetSpec('shaderThermal', 'scene', 'thermal-lime', 'grain', 1.0, _SHADER_CHARSET, scene='thermal', is_shader=True),
    'shaderPrism': _PresetSpec('shaderPrism', 'scene', 'thermal-prism', 'grain', 1.0, _SHADER_CHARSET, scene='prism', is_shader=True),
    'shaderRibbon': _PresetSpec('shaderRibbon', 'scene', 'wrapped-acid', 'hybrid', 1.0, _SHADER_CHARSET, scene='ribbon', is_shader=True),
    'shaderTopo': _PresetSpec('shaderTopo', 'scene', 'wrapped-solar', 'ascii', 1.0, _SHADER_CHARSET, scene='topographic', is_shader=True),
    'shaderZine': _PresetSpec('shaderZine', 'scene', 'aurora', 'halftone', 1.0, _SHADER_CHARSET, scene='zine', is_shader=True),
    'shaderGrain': _PresetSpec('shaderGrain', 'scene', 'riso-vermilion', 'grain', 0.9, _SHADER_CHARSET, scene='ribbon', is_shader=True),
    # Atmospheric (8)
    'halo': _PresetSpec('halo', 'scene', 'obsidian', 'plain', 1.0, ' .·:-=+*', scene='halo'),
    'swell': _PresetSpec('swell', 'scene', 'obsidian', 'plain', 1.0, ' .:-=+*#', scene='swell', mark='dot', contrast=0.62, brightness=-0.19),
    'drift': _PresetSpec('drift', 'scene', 'obsidian', 'plain', 1.0, ' .:-=+*#', scene='drift', brightness=0.05),
    'caustics': _PresetSpec('caustics', 'scene', 'obsidian', 'plain', 1.0, ' .:-=+*#', scene='caustics'),
    'contour': _PresetSpec('contour', 'scene', 'obsidian', 'plain', 1.0, ' .·-~=', scene='contour'),
    'mesh': _PresetSpec('mesh', 'scene', 'obsidian', 'plain', 1.0, ' .:-=+*#%@', scene='mesh'),
    'constellation': _PresetSpec('constellation', 'scene', 'obsidian', 'plain', 1.0, ' .·:+*#', scene='constellation'),
    'cascade': _PresetSpec('cascade', 'scene', 'obsidian', 'plain', 1.0, ' .:;|', scene='cascade'),
    # Editorial (5)
    'topographic': _PresetSpec('topographic', 'scene', 'obsidian', 'plain', 1.0, _SIM_RAMP, scene='topographic', contrast=1.08, brightness=-0.02),
    'ribbon': _PresetSpec('ribbon', 'scene', 'obsidian', 'plain', 1.0, _SIM_RAMP, scene='ribbon', contrast=1.06, brightness=-0.04),
    'zine': _PresetSpec('zine', 'scene', 'obsidian', 'plain', 1.0, _SIM_RAMP, scene='zine', mark='dot', contrast=0.92, brightness=-0.06),
    'interference': _PresetSpec('interference', 'scene', 'obsidian', 'plain', 1.0, ' .:-=+*#', scene='interference'),
    'wordField': _PresetSpec('wordField', 'scene', 'obsidian', 'plain', 1.0, ' .,:-+ASCIIFY', scene='flow', contrast=1.1),
    # Simulation (5)
    'fluid': _PresetSpec('fluid', 'fluid', 'obsidian', 'plain', 1.0, _FLUID_CHARSET),
    'ripple': _PresetSpec('ripple', 'scene', 'obsidian', 'plain', 1.0, ' .·:-~=', scene='ripple'),
    'estuary': _PresetSpec('estuary', 'estuary', 'obsidian', 'plain', 1.0, _SCATTER_LETTERS, glyph_order='scatter'),
    'capillary': _PresetSpec('capillary', 'capillary', 'obsidian', 'plain', 1.0, _SCATTER_LETTERS, glyph_order='scatter'),
    'shockwave': _PresetSpec('shockwave', 'shockwave', 'obsidian', 'plain', 1.0, _SCATTER_LETTERS, glyph_order='scatter'),
}


def _norm_id(s: str) -> str:
    return re.sub(r'[\s_-]+', '', s.strip().lower())


_PRESET_ALIASES: Dict[str, _PresetSpec] = {}
for _spec in _PRESET_SPECS.values():
    _PRESET_ALIASES[_spec.id.lower()] = _spec
    _PRESET_ALIASES[_norm_id(_spec.id)] = _spec

_PRESET_ALIASES['field'] = _PRESET_SPECS['wordField']
_PRESET_ALIASES['arcs'] = _PRESET_SPECS['shaderArcs']
_PRESET_ALIASES['thermal'] = _PRESET_SPECS['shaderThermal']
_PRESET_ALIASES['prism'] = _PRESET_SPECS['shaderPrism']
_PRESET_ALIASES['grain'] = _PRESET_SPECS['shaderGrain']
_PRESET_ALIASES['aurora'] = _PresetSpec('aurora', 'scene', 'obsidian', 'plain', 1.0, ' .:¦|', scene='aurora')
_PRESET_ALIASES['flow'] = _PresetSpec('flow', 'scene', 'obsidian', 'plain', 1.0, ' .,:-=+*#%@', scene='flow')
_PRESET_ALIASES['orb'] = _PresetSpec('orb', 'scene', 'obsidian', 'plain', 1.0, ' .,:-=+*#%@', scene='orb')


def _resolve_preset(preset_id: str) -> _PresetSpec:
    key = preset_id.strip() if isinstance(preset_id, str) else ''
    hit = _PRESET_SPECS.get(key) or _PRESET_ALIASES.get(key.lower()) or _PRESET_ALIASES.get(_norm_id(key))
    if hit is None:
        raise ValueError(
            f'Unknown background preset {preset_id!r}. Supported presets: {", ".join(BACKGROUND_FRAME_PRESETS)}.'
        )
    return hit


def _clamp01(v: float) -> float:
    return 0.0 if (v != v or v < 0.0) else (1.0 if v > 1.0 else v)


def _clamp(x: float, lo: float, hi: float) -> float:
    return lo if x < lo else (hi if x > hi else x)


def _fract(x: float) -> float:
    return x - math.floor(x)


def _smoothstep(a: float, b: float, x: float) -> float:
    span = b - a
    if span == 0:
        return 0.0 if x < a else 1.0
    t = (x - a) / span
    if t <= 0.0:
        return 0.0
    if t >= 1.0:
        return 1.0
    return t * t * (3.0 - 2.0 * t)


def _mix(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _hash_seed(seed: Union[int, float, str, None]) -> float:
    if isinstance(seed, (int, float)) and not isinstance(seed, bool) and math.isfinite(seed):
        return float(seed)
    if isinstance(seed, str) and seed:
        h = 2166136261
        for ch in seed:
            h ^= ord(ch)
            h = (h * 16777619) & 0xFFFFFFFF
        return (h % 10000) / 100.0 + 1.0
    return 1.0


def _hash1(n: float) -> float:
    v = math.sin(n * 127.1 + 311.7) * 43758.5453
    return v - math.floor(v)


def _hash3(x: float, y: float, z: float) -> float:
    v = math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
    return v - math.floor(v)


def _cell_hash(x: int, y: int) -> float:
    s = math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return s - math.floor(s)


def _scene_hash(x: float, y: float) -> float:
    px = _fract(x * 123.34)
    py = _fract(y * 456.21)
    d = px * (px + 45.32) + py * (py + 45.32)
    px += d
    py += d
    return _fract(px * py)


def _scene_noise(x: float, y: float) -> float:
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    a = _scene_hash(ix, iy)
    b = _scene_hash(ix + 1, iy)
    c = _scene_hash(ix, iy + 1)
    d = _scene_hash(ix + 1, iy + 1)
    return _mix(_mix(a, b, ux), _mix(c, d, ux), uy)


def _scene_fbm(x: float, y: float) -> float:
    v = 0.0
    a = 0.5
    for _ in range(5):
        v += a * _scene_noise(x, y)
        x = x * 2.03 + 1.7
        y = y * 2.03 + 9.2
        a *= 0.5
    return v


def _sim_hash2(ix: int, iy: int) -> float:
    n = (ix * 127 + iy * 311) & 0xFFFFFFFF
    if n >= 0x80000000:
        n -= 0x100000000
    n = (n >> 13) ^ n
    inner = (n * n * 15731 + 789221) & 0xFFFFFFFF
    val = (n * inner + 1376312589) & 0x7FFFFFFF
    return val / 0x7FFFFFFF


def _vnoise(x: float, y: float) -> float:
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0)
    uy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0)
    v00 = _sim_hash2(ix, iy)
    v10 = _sim_hash2(ix + 1, iy)
    v01 = _sim_hash2(ix, iy + 1)
    v11 = _sim_hash2(ix + 1, iy + 1)
    return _mix(_mix(v00, v10, ux), _mix(v01, v11, ux), uy)


def _parse_hex_rgb(hex_color: str) -> RgbTuple:
    m = _HEX_RE.match(hex_color.strip())
    if not m:
        return (240, 240, 240)
    h = m.group(1)
    if len(h) == 3:
        h = h[0] * 2 + h[1] * 2 + h[2] * 2
    n = int(h, 16)
    return ((n >> 16) & 255, (n >> 8) & 255, n & 255)


def _resolve_palette_stops(palette: Any, fallback_name: str) -> Tuple[str, ...]:
    if palette is not None:
        if isinstance(palette, str) and ',' in palette:
            parts = [p.strip() for p in palette.split(',') if _HEX_RE.match(p.strip())]
            if len(parts) >= 2:
                return tuple(parts)
        resolved = resolve_shader_palette(palette)
        if resolved is not None and len(resolved) >= 2:
            return tuple(resolved)
        if isinstance(palette, str):
            single = single_color_to_five_stops(palette)
            if single is not None:
                return tuple(single)
    fb = resolve_shader_palette(fallback_name)
    if fb is not None:
        return tuple(fb)
    return SHADER_PALETTES['thermal-violet']


def _build_stop_lut(stops: Sequence[RgbTuple]) -> Tuple[RgbTuple, ...]:
    """Pre-samples palette stops at 256 levels for O(1) per-pixel shading."""
    max_idx = len(stops) - 1
    if max_idx <= 0:
        return (stops[0],) * 256
    lut: List[RgbTuple] = []
    for i in range(256):
        scaled = (i / 255.0) * max_idx
        lo = int(math.floor(scaled))
        hi = lo + 1 if lo < max_idx else max_idx
        f = scaled - lo
        lut.append((
            js_round(stops[lo][0] + (stops[hi][0] - stops[lo][0]) * f),
            js_round(stops[lo][1] + (stops[hi][1] - stops[lo][1]) * f),
            js_round(stops[lo][2] + (stops[hi][2] - stops[lo][2]) * f),
        ))
    return tuple(lut)


def _sample_stops(stops: Sequence[RgbTuple], t: float) -> Tuple[float, float, float]:
    c = _clamp01(t)
    max_idx = len(stops) - 1
    if max_idx <= 0:
        return (float(stops[0][0]), float(stops[0][1]), float(stops[0][2]))
    scaled = c * max_idx
    lo = int(math.floor(scaled))
    hi = lo + 1 if lo < max_idx else max_idx
    f = scaled - lo
    return (
        stops[lo][0] + (stops[hi][0] - stops[lo][0]) * f,
        stops[lo][1] + (stops[hi][1] - stops[lo][1]) * f,
        stops[lo][2] + (stops[hi][2] - stops[lo][2]) * f,
    )


def _capped_dims(cols: int, rows: int, max_dim: int) -> Tuple[int, int]:
    longest = max(cols, rows)
    if longest <= max_dim:
        return cols, rows
    k = max_dim / longest
    return max(8, js_round(cols * k)), max(8, js_round(rows * k))


def _upsample_bilinear(src: List[float], sw: int, sh: int, dw: int, dh: int) -> List[float]:
    if sw == dw and sh == dh:
        return src
    dst = [0.0] * (dw * dh)
    sx_scale = (sw - 1) / (dw - 1) if (sw > 1 and dw > 1) else 0.0
    sy_scale = (sh - 1) / (dh - 1) if (sh > 1 and dh > 1) else 0.0
    x_map = []
    for x in range(dw):
        gx = x * sx_scale
        x0 = int(gx)
        x1 = x0 + 1 if x0 + 1 < sw else x0
        x_map.append((x0, x1, gx - x0))
    for y in range(dh):
        gy = y * sy_scale
        y0 = int(gy)
        y1 = y0 + 1 if y0 + 1 < sh else y0
        fy = gy - y0
        row0 = y0 * sw
        row1 = y1 * sw
        d_row = y * dw
        inv_fy = 1.0 - fy
        for x, (x0, x1, fx) in enumerate(x_map):
            inv_fx = 1.0 - fx
            top = src[row0 + x0] * inv_fx + src[row0 + x1] * fx
            bot = src[row1 + x0] * inv_fx + src[row1 + x1] * fx
            dst[d_row + x] = top * inv_fy + bot * fy
    return dst


def _fwidth(buf: List[float], at: int, x: int, y: int, cols: int, rows: int) -> float:
    dx = (buf[at + 1] - buf[at]) if x + 1 < cols else (buf[at] - buf[at - 1] if x > 0 else 0.0)
    dy = (buf[at + cols] - buf[at]) if y + 1 < rows else (buf[at] - buf[at - cols] if y > 0 else 0.0)
    return max(abs(dx) + abs(dy), 1e-4)


# ── CPU scenes (engine/src/kit/backgrounds/cpu-scenes.ts) ──

def _scene_tones(scene: str, cols: int, rows: int, pixel_w: int, pixel_h: int, time: float, scale: float = 1.0) -> List[float]:
    n = cols * rows
    out = [0.0] * n
    aspect = pixel_w / max(1.0, float(pixel_h))
    cell_h = pixel_h / max(1.0, float(rows))
    px_step = (cell_h / max(1.0, float(pixel_h))) * scale
    t = time + 40.0

    xs = [(((x + 0.5) / cols) - 0.5) * aspect * scale for x in range(cols)]
    ys = [(((y + 0.5) / rows) - 0.5) * scale for y in range(rows)]

    if scene == 'flow':
        tt = time * 0.08
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                qx = _scene_fbm(px * 1.6 + tt, py * 1.6 + tt)
                qy = _scene_fbm(px * 1.6 - tt + 3.1, py * 1.6 - tt + 3.1)
                out[row_off + x] = _smoothstep(0.28, 0.86, _scene_fbm(px * 1.8 + qx * 1.6 + tt * 0.6, py * 1.8 + qy * 1.6 - tt * 0.4))
    elif scene == 'orb':
        r = 0.36
        a = time * 0.25
        lx, ly, lz = math.cos(a) * 0.8, 0.55, math.sin(a) * 0.6 + 0.6
        ll = math.sqrt(lx * lx + ly * ly + lz * lz)
        lx /= ll
        ly /= ll
        lz /= ll
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                d = math.hypot(px, py)
                if d >= r:
                    out[row_off + x] = math.exp(-(((d - r) * 9.0) ** 2)) * 0.35
                else:
                    nz0 = math.sqrt(r * r - d * d)
                    nl = math.sqrt(px * px + py * py + nz0 * nz0)
                    nx, ny, nz = px / nl, -py / nl, nz0 / nl
                    diffuse = max(nx * lx + ny * ly + nz * lz, 0.0)
                    rim = (1.0 - nz) ** 2.5
                    lon = math.atan2(nx, nz) + time * 0.35
                    lat = math.asin(_clamp(ny, -1.0, 1.0))
                    out[row_off + x] = _clamp(diffuse * 0.85 + rim * 0.5 + (0.5 + 0.25 * math.sin(lat * 14.0) + 0.25 * math.sin(lon * 6.0)) * 0.12, 0.0, 1.0)
    elif scene == 'drift':
        tt = time * 0.045
        for y in range(rows):
            qy = ys[y] * 1.15
            row_off = y * cols
            for x in range(cols):
                qx = xs[x] * 1.15
                wx = _scene_fbm(qx * 0.7 + tt, qy * 0.7 - tt * 0.7)
                wy = _scene_fbm(qx * 0.7 + 4.3 - tt * 0.8, qy * 0.7 + tt + 1.7)
                out[row_off + x] = _smoothstep(0.36, 0.74, _scene_fbm(qx + wx * 1.3 + tt * 0.4, qy + wy * 1.3 + tt * 0.25))
    elif scene == 'swell':
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                s = math.sin(((px * 0.94 + py * 0.33) / 0.95 - time / 9.0) * _TAU)
                c = math.sin(((px * 0.6 - py * 0.8) / 0.58 - time / 13.0) * _TAU + s * 0.9)
                k = math.sin(((px * -0.29 + py * 0.96) / 0.36 + time / 17.0) * _TAU)
                out[row_off + x] = _smoothstep(0.3, 0.9, 0.5 + 0.5 * (s * 0.5 + c * 0.35 + k * 0.15))
    elif scene == 'caustics':
        tt = t * 0.12
        layer = [0.0] * n
        other = [0.0] * n
        for l_idx, target in ((0, layer), (1, other)):
            sc = 5.4 + l_idx * 2.4
            for y in range(rows):
                py = ys[y]
                row_off = y * cols
                for x in range(cols):
                    px = xs[x]
                    qx = (px if l_idx == 0 else 0.8 * px + 0.6 * py) * sc
                    qy = (py if l_idx == 0 else -0.6 * px + 0.8 * py) * sc
                    ox = math.sin(qy * 0.45 + tt * (1.0 + l_idx * 0.3)) * 1.3
                    oy = math.cos(qx * 0.4 - tt * (0.8 + l_idx * 0.4)) * 1.3
                    qx += ox
                    qy += oy
                    target[row_off + x] = (
                        math.sin(qx + 1.4 * math.sin(qy * 0.7 + tt))
                        + math.sin(qy * 1.1 + 1.2 * math.sin(qx * 0.8 - tt * 1.3)) * 0.9
                    )
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                k = row_off + x
                wa = _fwidth(layer, k, x, y, cols, rows)
                wb = _fwidth(other, k, x, y, cols, rows)
                la = abs(layer[k])
                lb = abs(other[k])
                a = (1.0 - _smoothstep(0.2, 1.5, la / wa)) * 0.78 + math.exp(-la / (wa * 5.0)) * 0.16
                b = (1.0 - _smoothstep(0.2, 1.5, lb / wb)) * 0.62 + math.exp(-lb / (wb * 5.0)) * 0.16
                light = max(a, b) + 0.3 * min(a, b)
                out[k] = _clamp(light * light * (0.85 + 0.15 * math.sin(tt * 3.0 + xs[x] * 1.7 - py * 1.1)), 0.0, 0.78)
    elif scene == 'contour':
        tt = t * 0.02
        level = [0.0] * n
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                qx = px * 1.15 + tt
                qy = py * 1.15 - tt * 0.6
                h = (
                    _scene_noise(qx, qy) * 0.62
                    + _scene_noise(qx * 2.07 + 3.1, qy * 2.07 + 3.1) * 0.27
                    + _scene_noise(qx * 4.3 - tt + 7.0, qy * 4.3 - tt + 7.0) * 0.11
                    + 0.08 * math.sin(tt * 2.0 + px * 0.8)
                )
                level[row_off + x] = h * 13.0
        for y in range(rows):
            row_off = y * cols
            for x in range(cols):
                at = row_off + x
                k = level[at]
                d = abs(_fract(k + 0.5) - 0.5) / _fwidth(level, at, x, y, cols, rows)
                major = 1.0 if ((math.floor(k + 0.5) % 5) + 5) % 5 < 0.5 else 0.0
                out[at] = (1.0 - _smoothstep(0.35, 1.25 - major * 0.25, d)) * _mix(0.55, 1.0, major)
    elif scene == 'aurora':
        tt = t * 0.05
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                a = 0.0
                for nn in range(3):
                    near = nn / 2.0
                    xx = px * (1.3 - near * 0.4) + nn * 3.7
                    hem = -0.28 + near * 0.3 + 0.16 * math.sin(xx * 1.3 + tt * (0.9 + nn * 0.25) + nn * 2.0) + 0.045 * math.sin(xx * 3.4 - tt * 1.5 + nn)
                    d = hem - py
                    body = math.exp(-d / (0.14 + near * 0.26)) * (0.45 + 0.55 * math.exp(-d / 0.03)) if d > 0 else math.exp(-(d * d) / 0.0002)
                    fold = 0.5 + 0.5 * math.sin(xx * 2.1 + tt * 0.9 + nn * 1.7 + 0.7 * math.sin(xx * 0.8 - tt * 0.6))
                    ray = _mix(_scene_hash(x, nn * 7.1), _scene_noise(x * 0.18 + nn * 9.0, tt * 0.7 + nn), 0.55)
                    layer = _clamp(body * (0.1 + 0.9 * fold * fold) * (0.2 + 0.8 * ray) * (0.4 + near * 0.6) * 4.2, 0.0, 1.0)
                    a = 1.0 - (1.0 - a) * (1.0 - layer)
                out[row_off + x] = _smoothstep(0.12, 0.9, a)
    elif scene == 'ripple':
        g = 0.72
        for y in range(rows):
            py = ys[y]
            idy = math.floor(py / g)
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                idx = math.floor(px / g)
                tone = 0.0
                for j in (-1, 0, 1):
                    cy = idy + j
                    for i in (-1, 0, 1):
                        cx = idx + i
                        hx = _scene_hash(cx, cy)
                        hy = _scene_hash(cx + 7.3, cy + 7.3)
                        period = 5.0 + hx * 5.0
                        age = _fract((t * 0.3 / period) * 4.0 + hy)
                        d = math.hypot(px - (cx + 0.2 + 0.6 * hx) * g, py - (cy + 0.2 + 0.6 * hy) * g)
                        r = age * 0.62
                        rings = max(0.0, math.cos((d - r) * 34.0)) * math.exp(-(((d - r) / 0.11) ** 2))
                        tone += rings * ((1.0 - age) ** 1.8) * _smoothstep(0.0, 0.06, age) * (0.7 + 0.3 * hx)
                out[row_off + x] = _clamp(tone * 1.25, 0.0, 1.0)
    elif scene == 'halo':
        rx = min(0.46, aspect * 0.4)
        ry = min(0.34, (0.36 / max(aspect, 0.01)) * 0.5 + 0.2)
        k_s = min(rx, ry)
        tt = t * 0.07
        breathe = 1.0 + 0.04 * math.sin(tt * 3.1)
        c1, s1 = math.cos(tt), math.sin(tt)
        c2, s2 = math.cos(-tt * 1.35), math.sin(-tt * 1.35)
        for y in range(rows):
            ey = ys[y] / ry
            row_off = y * cols
            for x in range(cols):
                ex = xs[x] / rx
                d = math.hypot(ex, ey)
                inv = 1.0 / max(d, 1e-5)
                dx, dy = ex * inv, ey * inv
                d1x, d1y = c1 * dx - s1 * dy, s1 * dx + c1 * dy
                d2x, d2y = c2 * dx - s2 * dy, s2 * dx + c2 * dy
                rays = 0.5 + 0.5 * _scene_noise(d1x * 2.4 + 3.1, d1y * 2.4 + 1.7) * (0.6 + 0.4 * _scene_noise(d2x * 5.2 + 7.3, d2y * 5.2 + 4.9))
                s = (d - breathe) * k_s
                rim = math.exp(-((s / 0.03) ** 2))
                corona = math.exp(-max(0.0, s) / (0.1 + 0.08 * rays)) * _smoothstep(-0.04, 0.015, s) * rays * _smoothstep(0.36, 0.12, s)
                out[row_off + x] = _clamp(rim * (0.55 + 0.45 * rays) + corona * 0.85, 0.0, 1.0)
    elif scene == 'interference':
        tt = t * 0.05
        ax, ay = -0.3 + 0.12 * math.sin(tt), 0.07 * math.cos(tt * 1.3)
        bx, by = 0.3 + 0.1 * math.cos(tt * 0.8), -0.06 * math.sin(tt * 1.1)
        f = _TAU / max(px_step * 4.6, 0.004)
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                val = math.cos(math.hypot(px - ax, py - ay) * f) + math.cos(math.hypot(px - bx, py - by) * f)
                out[row_off + x] = _smoothstep(0.7, 2.0, val)
    elif scene == 'mesh':
        tt = t * 0.07
        lights = []
        for nn in range(4):
            f = nn * 1.7
            s = 0.3 + 0.07 * math.sin(tt + f)
            lights.append((
                0.66 * math.sin(tt * (0.7 + f * 0.13) + f),
                0.34 * math.cos(tt * (0.9 - f * 0.07) + f * 1.3),
                s * s,
                0.8 - nn * 0.1,
            ))
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                m = 0.0
                for cx, cy, s2, gain in lights:
                    m += math.exp(-((px - cx) ** 2 + (py - cy) ** 2) / s2) * gain
                out[row_off + x] = _smoothstep(0.06, 1.1, m)
    elif scene == 'cascade':
        ch = 1.0 / max(1, rows)
        for y in range(rows):
            v = (y + 0.5) / rows
            row_off = y * cols
            for x in range(cols):
                tone = 0.0
                for nn in range(3):
                    for kk in range(2):
                        seed_v = nn * 13.1 + kk * 41.7
                        if _scene_hash(x, seed_v) < 1.0 - (0.5 - nn * 0.15):
                            continue
                        spd = (0.045 + nn * 0.07) * (0.75 + 0.5 * _scene_hash(x, seed_v + 2.0))
                        tail = 0.12 + nn * 0.16
                        d = _fract(t * spd + _scene_hash(x, seed_v + 5.0)) * (1.0 + tail * 2.0) - tail - v
                        if d < 0.0 or d > tail:
                            continue
                        head = (0.55 + nn * 0.22) if d < ch * 1.2 else 0.0
                        trail = ((1.0 - d / tail) ** 1.7) * (0.28 + nn * 0.3)
                        tone = max(tone, head, trail)
                out[row_off + x] = _clamp(tone, 0.0, 1.0)
    elif scene == 'constellation':
        g = 0.23
        tt = t * 0.18
        lw = max(px_step / g, 0.02)
        lw2 = lw * lw
        pts = [0.0] * 18
        last_x = None
        last_y = None
        for y in range(rows):
            qy = ys[y] / g
            idy = math.floor(qy)
            row_off = y * cols
            for x in range(cols):
                qx = xs[x] / g
                idx = math.floor(qx)
                if idx != last_x or idy != last_y:
                    last_x, last_y = idx, idy
                    for j in (-1, 0, 1):
                        cy = idy + j
                        for i in (-1, 0, 1):
                            cx = idx + i
                            h = _scene_hash(cx, cy)
                            k = _scene_hash(cx + 3.7, cy + 3.7)
                            at = ((j + 1) * 3 + i + 1) * 2
                            pts[at] = cx + 0.5 + 0.36 * math.sin(tt * (0.6 + h) + h * 6.28)
                            pts[at + 1] = cy + 0.5 + 0.36 * math.cos(tt * (0.5 + k) + k * 6.28)
                line_v = 0.0
                star_v = 0.0
                for n_i in range(9):
                    ex = qx - pts[n_i * 2]
                    ey = qy - pts[n_i * 2 + 1]
                    d2 = ex * ex + ey * ey
                    tw = 0.8 + 0.2 * math.sin(tt * 3.0 + n_i * 1.7)
                    sv = max(math.exp(-d2 / (lw2 * 1.6)), 0.38 * math.exp(-d2 / (lw2 * 7.0))) * tw
                    if sv > star_v:
                        star_v = sv
                    for m_i in range(n_i + 1, 9):
                        bax = pts[m_i * 2] - pts[n_i * 2]
                        bay = pts[m_i * 2 + 1] - pts[n_i * 2 + 1]
                        l2 = bax * bax + bay * bay
                        if l2 > 1.8225:
                            continue
                        length = math.sqrt(l2)
                        hh = _clamp((ex * bax + ey * bay) / l2, 0.0, 1.0)
                        d = math.hypot(ex - bax * hh, ey - bay * hh)
                        lv = (1.0 - _smoothstep(lw * 0.3, lw * 0.75, d)) * _smoothstep(1.35, 0.6, length) * 0.72
                        if lv > line_v:
                            line_v = lv
                out[row_off + x] = _clamp(max(line_v, star_v), 0.0, 1.0)
    elif scene == 'topographic':
        tt = t * 0.16
        band = [0.0] * n
        for y in range(rows):
            qy = ys[y] * 1.22
            row_off = y * cols
            for x in range(cols):
                qx = xs[x] * 1.22
                wx = _scene_noise(qx * 0.78 + tt * 0.45 + 11.7, qy * 0.78 - tt * 0.32 + 11.7) * 0.88
                wy = _scene_noise(qx * 0.78 - tt * 0.35 + 7.1, qy * 0.78 + tt * 0.42 + 11.7) * 0.88
                band[row_off + x] = _clamp(_scene_fbm(qx + wx, qy + wy) * 1.24 - 0.08, 0.0, 1.0)
        for y in range(rows):
            row_off = y * cols
            for x in range(cols):
                k = row_off + x
                elev = band[k]
                fw = _fwidth(band, k, x, y, cols, rows)
                d_line = abs(_fract(elev * 8.5 + 0.5) - 0.5) / (fw * 8.5)
                contour = 1.0 - _smoothstep(0.3, 1.35, d_line)
                d_idx = abs(_fract(elev * 2.125 + 0.5) - 0.5) / (fw * 2.125)
                idx_line = 1.0 - _smoothstep(0.35, 1.45, d_idx)
                out[k] = _clamp(_smoothstep(0.26, 0.92, elev) * 0.22 + contour * 0.54 + idx_line * 0.42, 0.0, 1.0)
    elif scene == 'ribbon':
        tt = t * 0.22
        for y in range(rows):
            qy = ys[y] * 1.12
            row_off = y * cols
            for x in range(cols):
                qx = xs[x] * 1.12
                wx = _scene_fbm(qx * 0.92 + tt * 0.35 + 17.3, qy * 0.92 - tt * 0.22 + 17.3)
                wy = _scene_fbm(qx * 0.92 - tt * 0.25 + 4.8, qy * 0.92 + tt * 0.31 + 17.3)
                flow = qx * 1.48 + qy * 0.86 + wx * 2.35 + wy * 1.65 - tt * 0.62
                fold = math.sin(flow * 2.6) * 0.65 + math.cos((qx * 0.92 - qy * 1.28 + wy * 2.25) * 2.2 + tt * 0.48) * 0.35
                body = _smoothstep(-0.22, 0.76, fold) * 0.56
                crest = math.exp(-(((fold - 0.62) / 0.18) ** 2)) * 0.58
                out[row_off + x] = _clamp(body + crest, 0.0, 1.0)
    elif scene == 'zine':
        tt = t * 0.3
        c45 = 0.70710678
        cax, cay = -0.24 + 0.16 * math.cos(tt * 0.42 + 1.9), -0.06 + 0.16 * math.sin(tt * 0.34 + 1.9)
        cbx, cby = 0.24 + 0.18 * math.sin(tt * 0.31 + 3.2), 0.06 + 0.16 * math.cos(tt * 0.39 + 2.5)
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                da = math.hypot(px - cax, py - cay)
                db = math.hypot(px - cbx, py - cby)
                ra = 0.5 + 0.5 * math.cos(da * 19.0 - tt * 1.5)
                rb = 0.5 + 0.5 * math.cos(db * 16.0 + tt * 1.2)
                carrier = (ra * 0.55 + rb * 0.45) * 0.45 + abs(ra - rb) * 0.64
                rpx = c45 * px - c45 * py
                rpy = c45 * px + c45 * py
                screen = 0.88 + 0.12 * math.cos(rpx * 36.0) * math.cos(rpy * 36.0)
                env = _smoothstep(1.35, 0.22, min(da, db))
                out[row_off + x] = _clamp(_smoothstep(0.16, 0.92, carrier * screen) * (0.38 + 0.62 * env), 0.0, 1.0)
    elif scene == 'arcs':
        for y in range(rows):
            sy = abs(ys[y])
            de = max(0.0, 0.5 - sy)
            half_w = 0.085 + max(0.0, 0.36 - de) * 0.54
            vert = math.exp(-((de / 0.25) ** 1.42)) * _smoothstep(0.37, 0.015, de)
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                sway = (_scene_noise(px * 3.4, sy * 3.8 - t * 0.36) - 0.5) * 0.028
                r = math.hypot(px * 0.72, sy + 0.06)
                horiz = math.exp(-((px / half_w) ** 2))
                wave = (0.5 + 0.5 * math.cos(r * 86.0 + t * 1.85 + sway * 18.0)) ** 1.32
                out[row_off + x] = _clamp((max(0.0, horiz * vert * (0.04 + 1.24 * wave)) ** 0.86) * 0.96, 0.0, 1.0)
    elif scene == 'thermal':
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                rpx = 0.898 * px - 0.438 * py
                rpy = 0.438 * px + 0.898 * py
                ha = hb = 0.0
                for s_idx in (0, 1):
                    qx = rpx if s_idx == 0 else -rpx + 0.1
                    qy = rpy if s_idx == 0 else -rpy
                    tt = t * 0.55 + s_idx * 1.35
                    m = _smoothstep(0.09, 0.24, qy)
                    if m > 0.001:
                        fl = (
                            0.072 * math.sin(qx * 3.5 - tt * 1.05)
                            + 0.042 * math.cos(qx * 6.0 + tt * 0.78)
                            + (_scene_noise(qx * 2.2 - tt * 0.36, qy * 2.1 + 1.7) - 0.5) * 0.088
                        )
                        y1 = 0.27 + fl
                        y2 = 0.44 + fl * 0.84 + 0.038 * math.sin(qx * 4.8 + tt * 1.25)
                        c1 = 0.72 + 0.38 * (0.5 + 0.5 * math.sin(qx * 3.4 - tt * 1.35 + 0.4))
                        c2 = 0.66 + 0.42 * (0.5 + 0.5 * math.cos(qx * 4.1 + tt * 0.95))
                        v = _clamp((math.exp(-(((qy - y1) / 0.056) ** 2)) * c1 + math.exp(-(((qy - y2) / 0.068) ** 2)) * c2 * 0.94) * m, 0.0, 1.0)
                        if s_idx == 0:
                            ha = v
                        else:
                            hb = v
                out[row_off + x] = _clamp(max(ha, hb), 0.0, 1.0)
    elif scene == 'prism':
        tt = t * 0.28
        c1x, c1y = -0.08 + math.sin(tt * 0.62) * 0.055, -0.28 + math.cos(tt * 0.46) * 0.024
        c2x, c2y = 0.36 + math.cos(tt * 0.54) * 0.055, 0.37 + math.sin(tt * 0.52) * 0.024
        for y in range(rows):
            py = ys[y]
            row_off = y * cols
            for x in range(cols):
                px = xs[x]
                tpx = 0.966 * px - 0.259 * py
                tpy = 0.259 * px + 0.966 * py
                dx1 = tpx - c1x
                dy1 = (tpy - c1y) + 0.42 * dx1 * dx1
                d1sq = (dx1 / 0.44) ** 2 + (dy1 / 0.21) ** 2
                h1 = math.exp(-d1sq * 1.75) * _smoothstep(1.85, 0.42, d1sq) * (0.08 + 1.1 * ((0.5 + 0.5 * math.cos(dy1 * 48.0 - t * 1.25)) ** 1.32))
                dx2 = tpx - c2x
                dy2 = (tpy - c2y) + 0.42 * dx2 * dx2
                d2sq = (dx2 / 0.44) ** 2 + (dy2 / 0.21) ** 2
                h2 = math.exp(-d2sq * 1.75) * _smoothstep(1.85, 0.42, d2sq) * (0.08 + 1.1 * ((0.5 + 0.5 * math.cos(dy2 * 48.0 + t * 1.1)) ** 1.32))
                out[row_off + x] = _clamp(max(h1, h2), 0.0, 1.0)
    return out


# ── Simulations (fluid, estuary, capillary, shockwave) ──

def _fluid_tones(cols: int, rows: int, aspect: float, t: float, finish: str) -> List[float]:
    sw, sh = _capped_dims(cols, rows, 128)
    sim = [0.0] * (sw * sh)
    opaque = finish != 'plain'
    for y in range(sh):
        py = (y / sh) - 0.5
        row_off = y * sw
        for x in range(sw):
            px = ((x / sw) - 0.5) * aspect
            qx = px + 0.22 * math.sin(py * 5.2 + t * 0.17) + 0.15 * math.sin(px * 2.4 - py * 3.1 - t * 0.1)
            qy = py + 0.19 * math.sin(px * 3.5 + t * 0.13)
            radius = math.hypot(qx * 0.8 + 0.18, qy * 1.1)
            folds = 0.5 + 0.5 * math.sin(radius * 14.0 - qx * 2.8 + math.sin(qy * 5.0) * 1.4 - t * 0.24)
            cloud = 0.5 + 0.5 * math.sin(qx * 3.6 - qy * 2.9 + t * 0.09)
            light = _clamp(folds * folds * (0.48 + cloud * 0.32) - 0.075, 0.0, 1.0)
            raw = js_round(light * 255.0)
            if opaque:
                sim[row_off + x] = 0.0 if raw < 10 else min(1.0, ((raw / 255.0) ** 0.88) * (285.0 / 255.0))
            else:
                v = 0.0 if raw < 10 else min(255.0, raw * 1.45)
                sim[row_off + x] = (0.299 * v + 0.587 * (v * (185.0 / 232.0))) / 255.0
    return _upsample_bilinear(sim, sw, sh, cols, rows)


def _estuary_tones(cols: int, rows: int, t: float, seed_num: float) -> List[float]:
    sw, sh = _capped_dims(cols, rows, 112)
    freq = 5.2 / max(8, sh)
    et = t * 0.16
    s = seed_num * 17.3
    lw = (sw >> 1) + 2
    lh = (sh >> 1) + 2
    lattice = [0.0] * (lw * lh)
    for j in range(lh):
        y2 = j * 2
        row_off = j * lw
        for i in range(lw):
            x2 = i * 2
            px = x2 * freq * 0.68 + et + 31.4 + s
            py = y2 * freq - et * 0.3 + 57.9
            wx = _vnoise(px * 0.8 + s, py * 0.8) + 0.5 * _vnoise(px * 1.9 - et * 0.7, py * 1.9 + 2.1) - 0.75
            wy = _vnoise(px * 0.8 - et * 0.5, py * 0.8 + s + 5.2) + 0.5 * _vnoise(px * 1.9 + 7.7, py * 1.9 - et * 0.6) - 0.75
            qx, qy = px + wx * 2.2, py + wy * 1.6
            lattice[row_off + i] = (
                _vnoise(qx, qy) * 0.5
                + _vnoise(qx * 2.05 + 3.1, qy * 2.2 - et * 0.8) * 0.27
                + _vnoise(qx * 4.3 - et, qy * 4.6 + s) * 0.15
                + _vnoise(qx * 8.9 + s, qy * 9.4 - et * 1.3) * 0.08
            )
    sim = [0.0] * (sw * sh)
    for y in range(sh):
        gy = min(lh - 1.001, max(0.0, y / 2.0))
        iy = int(gy)
        fy = gy - iy
        row_off = y * sw
        for x in range(sw):
            gx = min(lw - 1.001, max(0.0, x / 2.0))
            ix = int(gx)
            fx = gx - ix
            k = iy * lw + ix
            n = (lattice[k] * (1.0 - fx) + lattice[k + 1] * fx) * (1.0 - fy) + (lattice[k + lw] * (1.0 - fx) + lattice[k + lw + 1] * fx) * fy
            v = 0.015 + 0.21 * _smoothstep(0.42, 0.78, n)
            if v <= 0.018:
                sim[row_off + x] = 0.0
            elif v <= 0.225:
                sim[row_off + x] = (((v - 0.018) / 0.207) ** 0.84) * 0.68
            else:
                sim[row_off + x] = min(1.0, 0.68 + ((v - 0.225) / 0.725) * 0.32)
    return _upsample_bilinear(sim, sw, sh, cols, rows)


def _capillary_tones(cols: int, rows: int, time: float, seed_num: float) -> List[float]:
    sw, sh = _capped_dims(cols, rows, 96)
    n = sw * sh
    vein = [0.0] * n
    core = [0.0] * n
    S = max(6.0, sh * 0.46)
    warp = S * 0.42
    fw = 1.4 / S
    s = seed_num * 13.7
    gx = math.ceil(sw / S) + 2
    gy = math.ceil(sh / S) + 2
    px_pts = [0.0] * (gx * gy)
    py_pts = [0.0] * (gx * gy)
    for j in range(gy):
        for i in range(gx):
            k = j * gx + i
            px_pts[k] = (i - 1 + 0.15 + 0.7 * _sim_hash2(int(i * 3 + 11 + seed_num * 7), int(j * 5 + 3))) * S
            py_pts[k] = (j - 1 + 0.15 + 0.7 * _sim_hash2(int(i * 7 + 2), int(j * 3 + 17 + seed_num * 5))) * S
    lx, ly = 0.83, -0.55
    for y in range(sh):
        row_off = y * sw
        for x in range(sw):
            qx = x + (_vnoise(x * fw + s, y * fw) - 0.5) * 2.0 * warp
            qy = y + (_vnoise(x * fw - 7.1, y * fw + s + 3.3) - 0.5) * 2.0 * warp
            ci = math.floor(qx / S) + 1
            cj = math.floor(qy / S) + 1
            d1 = d2 = math.inf
            a_i = b_i = 0
            for j in range(max(0, cj - 1), min(gy, cj + 2)):
                j_off = j * gx
                for i in range(max(0, ci - 1), min(gx, ci + 2)):
                    k = j_off + i
                    dx, dy = qx - px_pts[k], qy - py_pts[k]
                    d = dx * dx + dy * dy
                    if d < d1:
                        d2, b_i = d1, a_i
                        d1, a_i = d, k
                    elif d < d2:
                        d2, b_i = d, k
            nx = px_pts[a_i] - px_pts[b_i]
            ny = py_pts[a_i] - py_pts[b_i]
            span = math.hypot(nx, ny) or 1.0
            nx /= span
            ny /= span
            e = (d2 - d1) / (2.0 * span)
            thick = 0.45 + 1.4 * _smoothstep(0.5, 0.92, _vnoise(x * fw * 0.6 + 9.1, y * fw * 0.6 - s))
            c = math.exp(-((e / thick) ** 2))
            side = _smoothstep(-0.1, 0.7, nx * lx + ny * ly)
            halo = math.exp(-e / (thick * 4.0)) * 0.42 * side
            idx = row_off + x
            core[idx] = c
            vein[idx] = min(1.0, c + halo) * (0.55 + 0.6 * _vnoise(x * fw * 0.8 + s * 2.0, y * fw * 0.8 + 1.7))

    # Deterministic pulse travelling outward along the vein network (matching Capillary.press + wave)
    period = 2.8
    cycle = ((time % period) + period) % period
    idx_c = math.floor(time / period)
    cx = sw * (0.28 + 0.44 * _hash1(seed_num + idx_c * 3.1))
    cy = sh * (0.28 + 0.44 * _hash1(seed_num * 1.7 + idx_c * 5.3 + 2.0))
    wave_r = cycle * sh * 0.48
    wave_w = max(2.0, sh * 0.11)
    fade = math.exp(-cycle / 1.2)
    sim = [0.0] * n
    for y in range(sh):
        ey = y - cy
        row_off = y * sw
        for x in range(sw):
            i = row_off + x
            d = math.hypot(x - cx, ey)
            ring = math.exp(-(((d - wave_r) / wave_w) ** 2)) * fade * 1.35
            spot = math.exp(-((d / max(2.0, sh * 0.09)) ** 2)) * math.exp(-cycle / 0.8)
            lit = max(ring, spot) * min(1.0, vein[i] * 3.5 + core[i] * 1.5)
            v = vein[i] * 0.17 + (min(1.0, lit * 1.3) * min(1.0, 1.2 * core[i] + 1.5 * vein[i]) * 0.9 if lit > 0 else 0.0)
            if v <= 0.005:
                sim[i] = 0.0
            elif v <= 0.17:
                sim[i] = (((v - 0.005) / 0.165) ** 0.78) * 0.64
            else:
                sim[i] = min(1.0, 0.64 + ((v - 0.17) / 0.83) * 0.36)
    return _upsample_bilinear(sim, sw, sh, cols, rows)


def _shockwave_tones(cols: int, rows: int, time: float, t: float, seed_num: float) -> List[float]:
    sw, sh = _capped_dims(cols, rows, 112)
    n = sw * sh
    wx, wy = math.cos(-0.42), math.sin(-0.42)
    freq = 3.6 / max(8, sh)
    s_wind = seed_num * 23.1
    dens = [0.0] * n
    streaks = [0.0] * n
    grain = [0.0] * n
    sim = [0.0] * n
    for y in range(sh):
        row_off = y * sw
        for x in range(sw):
            i = row_off + x
            grain[i] = _sim_hash2(x * 3 + 7, y * 5 + 11)
            a = (x * wx + y * wy) * freq + 29.3
            c = (-x * wy + y * wx) * freq + 43.1
            st = _vnoise(a * 0.9 - t * 0.55 + s_wind, c * 5.2) * 0.65 + _vnoise(a * 2.1 - t * 0.9, c * 9.5 + s_wind) * 0.35
            gu = _vnoise(a * 0.45 - t * 0.3, c * 0.9 + s_wind + 4.4)
            dn = st * _smoothstep(0.38, 0.75, gu)
            dens[i] = dn
            streaks[i] = st
            sim[i] = 0.01 + 0.04 * _smoothstep(0.52, 0.8, dn)

    period = 3.2
    phase = ((time % period) + period) % period
    ring_idx = math.floor(time / period)
    cx = sw * (0.28 + 0.44 * _hash1(seed_num + ring_idx * 3.7))
    cy = sh * (0.28 + 0.44 * _hash1(seed_num * 1.9 + ring_idx * 6.1))
    ring_seed = (seed_num * 7.31 + 13.7) % 97.0
    glow = _smoothstep(0.0, 0.06, phase) * math.exp(-((phase / 1.6) ** 2))
    if glow > 0.002:
        reach_r = 0.436 * sh
        radius = lambda age: reach_r * (1.0 - math.exp(-(max(0.0, age) + 0.09) / 0.82))
        r = radius(phase)
        o0, o1 = max(0.3, sh * 0.004), max(max(0.3, sh * 0.004) + 0.5, sh * 0.017)
        i0, i1 = max(0.6, sh * 0.01), max(max(0.6, sh * 0.01) + 0.6, sh * 0.028)
        gap = 0.08 + 0.2 * _smoothstep(0.5, 1.6, phase)
        r2 = radius(phase - (0.36 + 0.15 * _smoothstep(0.4, 1.33, phase)))
        s2 = max(1.0, sh * 0.025)
        a2 = 0.23 * _smoothstep(0.0, 0.1, phase) * math.exp(-((phase / 2.0) ** 4))
        wob = r * 0.025
        reach = r + wob + o1
        y0, y1 = max(0, math.floor(cy - reach)), min(sh, math.ceil(cy + reach))
        x0, x1 = max(0, math.floor(cx - reach)), min(sw, math.ceil(cx + reach))
        for y in range(y0, y1):
            ey = y - cy
            row_off = y * sw
            for x in range(x0, x1):
                ex = x - cx
                d = math.hypot(ex, ey)
                if d > reach:
                    continue
                ux = ex / d if d > 0 else 1.0
                uy = ey / d if d > 0 else 0.0
                around_r = _vnoise(ux * 1.3 + ring_seed + 11.0, uy * 1.3 + (ring_seed + 11.0) * 1.7)
                re_v = r + wob * (2.0 * around_r - 1.0)
                e = d - re_v
                band = (1.0 - _smoothstep(o0, o1, e)) if e >= 0 else _smoothstep(-i1, -i0, e)
                i = row_off + x
                lit = _smoothstep(0.15, 0.6, dens[i])
                add_v = 0.0
                if band > 0:
                    p1 = _vnoise(ux * 2.6 + ring_seed, uy * 2.6 + ring_seed * 1.7)
                    p2 = _vnoise(ux * 7.5 + ring_seed + 5.3, uy * 7.5 + (ring_seed + 5.3) * 1.7)
                    patch = 0.5 * p1 + 0.5 * p2
                    keep = _smoothstep(gap, gap + 0.08, patch) * (0.7 + 0.6 * patch)
                    wisp = 0.3 + 0.7 * _smoothstep(0.3, 0.58, streaks[i])
                    add_v = glow * 0.78 * band * keep * wisp * (0.65 + 0.35 * grain[i])
                if e < 0:
                    q = (d - r2) / s2
                    add_v += lit * (a2 * math.exp(-0.5 * q * q) + glow * 0.05 * (1.0 if d > r2 else 0.5)) * (1.0 - band)
                sim[i] = 1.0 - (1.0 - sim[i]) * (1.0 - min(1.0, add_v))

    for i in range(n):
        v = sim[i]
        base = max(0.0, v - 0.011)
        wind = min(0.48, base * 12.5)
        active = max(0.0, v - 0.052) / 0.948
        sim[i] = min(1.0, wind + active * 0.72)
    return _upsample_bilinear(sim, sw, sh, cols, rows)


def _apply_tone_curve(tones: List[float], contrast: float, brightness: float, gamma: float) -> None:
    if contrast == 1.0 and brightness == 0.0 and gamma == 1.0:
        return
    inv_g = 1.0 / max(0.05, gamma)
    for i, val in enumerate(tones):
        v = _clamp01((val - 0.5) * contrast + 0.5 + brightness)
        if gamma != 1.0:
            v = v ** inv_g
        tones[i] = v


def _evaluate_tones(
    spec: _PresetSpec,
    cols: int,
    rows: int,
    pixel_w: int,
    pixel_h: int,
    time: float,
    seed_num: float,
    finish: str,
    contrast: float,
    brightness: float,
    gamma: float,
    max_eval_dim: int = 128,
) -> List[float]:
    seed_shift = (seed_num - 1.0) * 7.31
    t = time + seed_shift
    aspect = pixel_w / max(1.0, float(pixel_h))

    if spec.kind == 'scene' and spec.scene:
        ew, eh = _capped_dims(cols, rows, max_eval_dim)
        raw = _scene_tones(spec.scene, ew, eh, pixel_w, pixel_h, t, spec.scale)
        tones = _upsample_bilinear(raw, ew, eh, cols, rows)
    elif spec.kind == 'fluid':
        tones = _fluid_tones(cols, rows, aspect, t, finish)
    elif spec.kind == 'estuary':
        tones = _estuary_tones(cols, rows, t, seed_num)
    elif spec.kind == 'capillary':
        tones = _capillary_tones(cols, rows, time, seed_num)
    else:
        tones = _shockwave_tones(cols, rows, time, t, seed_num)

    _apply_tone_curve(tones, contrast, brightness, gamma)
    return tones


# ── Surface finish shading (all 11 unified finishes) ──

def _shade_finish_rgba(
    tones: List[float],
    w: int,
    h: int,
    stops_rgb: Sequence[RgbTuple],
    finish: str,
    time: float,
    seed_num: float,
    glyph_mask: Optional[bytes] = None,
    custom_bg_rgb: Optional[RgbTuple] = None,
) -> bytearray:
    out = bytearray(w * h * 4)
    effective_stops = (custom_bg_rgb, *stops_rgb[1:]) if custom_bg_rgb is not None else tuple(stops_rgb)
    lut = _build_stop_lut(effective_stops)
    ground_rgb = custom_bg_rgb if custom_bg_rgb is not None else (stops_rgb[0] if stops_rgb else (11, 11, 10))
    foil_paper = custom_bg_rgb if custom_bg_rgb is not None else _FOIL_PAPER

    if finish in ('gradient', 'plain', 'ascii', 'hybrid'):
        for k, val in enumerate(tones):
            idx = int(val * 255.0 + 0.5)
            idx = 0 if idx < 0 else (255 if idx > 255 else idx)
            r, g, b = lut[idx]
            o = k * 4
            out[o] = r
            out[o + 1] = g
            out[o + 2] = b
            out[o + 3] = 255
        return out

    if finish == 'bayer':
        b8 = [bayer(i & 7, i >> 3, 8) * 0.38 for i in range(64)]
        for y in range(h):
            b_row = (y & 7) << 3
            row_off = y * w
            for x in range(w):
                k = row_off + x
                t = tones[k] + b8[b_row | (x & 7)]
                idx = int(t * 255.0 + 0.5)
                idx = 0 if idx < 0 else (255 if idx > 255 else idx)
                r, g, b = lut[idx]
                o = k * 4
                out[o] = r
                out[o + 1] = g
                out[o + 2] = b
                out[o + 3] = 255
        return out

    if finish == 'grain':
        grain_frame = math.floor(time * 24.0) + js_round(seed_num * 13.0)
        for y in range(h):
            row_off = y * w
            for x in range(w):
                k = row_off + x
                idx = int(tones[k] * 255.0 + 0.5)
                idx = 0 if idx < 0 else (255 if idx > 255 else idx)
                r, g, b = lut[idx]
                g_off = (_hash3(x, y, grain_frame) - 0.5) * 35.7
                o = k * 4
                out[o] = max(0, min(255, js_round(r + g_off)))
                out[o + 1] = max(0, min(255, js_round(g + g_off)))
                out[o + 2] = max(0, min(255, js_round(b + g_off)))
                out[o + 3] = 255
        return out

    if finish == 'halftone':
        pitch = max(4, min(6, js_round(min(w, h) * 0.14) or 6))
        gr, gg, gb = ground_rgb
        for y in range(h):
            row_off = y * w
            for x in range(w):
                k = row_off + x
                tone = _clamp01(tones[k])
                rx = x * _C45 - y * _C45
                ry = x * _C45 + y * _C45
                fx = (rx / pitch) - math.floor(rx / pitch) - 0.5
                fy = (ry / pitch) - math.floor(ry / pitch) - 0.5
                r_dist = math.hypot(fx, fy)
                rad = math.sqrt(min(0.96, tone)) * 0.50
                dot_mask = (1.0 - _smoothstep(rad - 0.06, rad + 0.06, r_dist)) * _smoothstep(0.03, 0.12, tone)
                ink_t = min(1.0, max(0.18, tone * 0.92 + 0.16))
                ir, ig, ib = lut[int(ink_t * 255.0 + 0.5)]
                o = k * 4
                out[o] = max(0, min(255, js_round(gr + (ir - gr) * dot_mask)))
                out[o + 1] = max(0, min(255, js_round(gg + (ig - gg) * dot_mask)))
                out[o + 2] = max(0, min(255, js_round(gb + (ib - gb) * dot_mask)))
                out[o + 3] = 255
        return out

    # Luxury optical finishes: mercury, prism, foil, silk
    for y in range(h):
        row_off = y * w
        for x in range(w):
            k = row_off + x
            tone = _clamp01(tones[k])
            dx = (tones[k + 1] - tone) if x + 1 < w else (tone - tones[k - 1] if x > 0 else 0.0)
            dy = (tones[k + w] - tone) if y + 1 < h else (tone - tones[k - w] if y > 0 else 0.0)
            slope = math.hypot(dx, dy)
            shaped = tone ** 0.85
            g_mask = min(1.0, (glyph_mask[k] / 255.0) * 1.15) if glyph_mask is not None else 0.0

            if finish == 'mercury':
                spec = max(0.0, min(1.0, (-dx * 0.7 - dy * 0.7) * 6.0 + slope * 3.5))
                br, bg_c, bb = _sample_stops(effective_stops, shaped)
                sheen = spec * spec * 170.0
                r = min(255.0, br * 0.78 + sheen + 28.0)
                g = min(255.0, bg_c * 0.80 + sheen + 30.0)
                b = min(255.0, bb * 0.85 + sheen + 38.0)
                if g_mask > 0:
                    etch = _smoothstep(0.52, 0.92, shaped)
                    er = r * 0.26 * (1.0 - etch) + (192.0 + 63.0 * shaped) * etch
                    eg = g * 0.26 * (1.0 - etch) + (190.0 + 62.0 * shaped) * etch
                    eb = b * 0.26 * (1.0 - etch) + (188.0 + 60.0 * shaped) * etch
                    ma = g_mask * 0.72
                    r = r * (1.0 - ma) + er * ma
                    g = g * (1.0 - ma) + eg * ma
                    b = b * (1.0 - ma) + eb * ma
            elif finish == 'prism':
                shift = max(1, js_round(2.0 + slope * 14.0))
                tr = tones[row_off + min(w - 1, x + shift)]
                tb = tones[row_off + max(0, x - shift)]
                r = _sample_stops(effective_stops, tr)[0]
                g = _sample_stops(effective_stops, shaped)[1]
                b = _sample_stops(effective_stops, tb)[2]
                if g_mask > 0:
                    fm = g_mask * (0.48 + 0.42 * shaped)
                    r = min(255.0, r * (1.0 - fm) + min(255.0, r * 1.4 + 62.0) * fm)
                    g = min(255.0, g * (1.0 - fm) + min(255.0, g * 1.4 + 68.0) * fm)
                    b = min(255.0, b * (1.0 - fm) + min(255.0, b * 1.4 + 78.0) * fm)
            elif finish == 'foil':
                p_grain = (_hash3(x, y, 17) - 0.5) * 6.0
                p_light = 0.78 + 0.42 * _clamp01((-dx * 1.6 - dy * 1.6) * 0.5 + 0.5)
                pr = foil_paper[0] * p_light + p_grain
                pg = foil_paper[1] * p_light + p_grain
                pb = foil_paper[2] * p_light + p_grain
                brush = (_hash3(math.floor(x * 0.16), math.floor(y * 0.8), 31) - 0.5) * 0.22
                ndl = _clamp01(0.5 + (-dx * 3.5 - dy * 3.5 + brush) * 0.7)
                spec = _clamp01((-dx * 0.65 - dy * 0.75 + slope * 0.8 + brush * 0.5) * 2.2) ** 2
                gm_t = _clamp01(0.30 + shaped * 0.68 + ndl * 0.35)
                gmr = _GOLD_DEEP[0] + (_GOLD_RICH[0] - _GOLD_DEEP[0]) * gm_t
                gmg = _GOLD_DEEP[1] + (_GOLD_RICH[1] - _GOLD_DEEP[1]) * gm_t
                gmb = _GOLD_DEEP[2] + (_GOLD_RICH[2] - _GOLD_DEEP[2]) * gm_t
                sp_t = _clamp01(spec * 0.62)
                ir = gmr + (_GOLD_HOT[0] - gmr) * sp_t
                ig = gmg + (_GOLD_HOT[1] - gmg) * sp_t
                ib = gmb + (_GOLD_HOT[2] - gmb) * sp_t
                plate_cov = _smoothstep(0.28, 0.74, shaped)
                glyph_cov = g_mask * _smoothstep(0.04, 0.22, shaped + slope * 2.5)
                plate_r = ir * (1.0 - g_mask * 0.46) + _GOLD_HOT[0] * (g_mask * 0.18)
                plate_g = ig * (1.0 - g_mask * 0.46) + _GOLD_HOT[1] * (g_mask * 0.18)
                plate_b = ib * (1.0 - g_mask * 0.46) + _GOLD_HOT[2] * (g_mask * 0.18)
                pc = plate_cov * 0.92
                sr = pr * (1.0 - pc) + plate_r * pc
                sg = pg * (1.0 - pc) + plate_g * pc
                sb = pb * (1.0 - pc) + plate_b * pc
                stamp = glyph_cov * (1.0 - plate_cov * 0.65)
                r = sr * (1.0 - stamp) + ir * stamp
                g = sg * (1.0 - stamp) + ig * stamp
                b = sb * (1.0 - stamp) + ib * stamp
            else:
                # silk
                weave = 0.06 * math.sin((x + y) * 1.4 - time * 1.2) + 0.05 * math.cos((x - y) * 0.7)
                sheen = max(0.0, (-dx * 0.6 - dy * 0.8) * 3.5)
                r, g, b = _sample_stops(effective_stops, _clamp01(shaped + weave + sheen * 0.25))
                if g_mask > 0:
                    g_mix = g_mask * _smoothstep(0.02, 0.16, shaped + slope * 2.0)
                    gr = min(255.0, r * 1.25 + 48.0 + sheen * 60.0)
                    gg = min(255.0, g * 1.25 + 46.0 + sheen * 58.0)
                    gb = min(255.0, b * 1.25 + 44.0 + sheen * 56.0)
                    r = r * (1.0 - g_mix) + gr * g_mix
                    g = g * (1.0 - g_mix) + gg * g_mix
                    b = b * (1.0 - g_mix) + gb * g_mix

            o = k * 4
            out[o] = max(0, min(255, js_round(r)))
            out[o + 1] = max(0, min(255, js_round(g)))
            out[o + 2] = max(0, min(255, js_round(b)))
            out[o + 3] = 255
    return out


def _maybe_apply_dither(
    rgba: bytearray,
    width: int,
    height: int,
    palette_hex: Sequence[str],
    dither: Any,
    dither_algorithm: Optional[str],
    dither_color_space: str,
    time: float,
) -> bool:
    algo = dither_algorithm
    amount = 1.0
    if isinstance(dither, str) and dither.strip():
        low = dither.strip().lower()
        if low not in ('none', 'false'):
            algo = resolve_dither_algorithm(low)
    elif dither is True:
        algo = algo or 'bayer8'
    elif isinstance(dither, (int, float)) and not isinstance(dither, bool) and math.isfinite(dither) and dither > 0:
        algo = algo or 'bayer8'
        amount = _clamp01(float(dither))
    if not algo or algo == 'none':
        return False
    dither_pixels(
        rgba,
        width,
        height,
        algorithm=resolve_dither_algorithm(algo),
        palette='custom',
        colors=list(palette_hex),
        amount=amount,
        threshold=0.5,
        motion='none',
        speed=0.0,
        direction=45.0,
        color_space=dither_color_space,
        linear=True,
        serpentine=True,
        time=time,
    )
    return True


def _tones_from_dithered_rgba(rgba: bytearray, stops_rgb: Sequence[RgbTuple]) -> List[float]:
    n = len(rgba) // 4
    out = [0.0] * n
    max_idx = max(1, len(stops_rgb) - 1)
    for i in range(n):
        o = i * 4
        r, g, b = rgba[o], rgba[o + 1], rgba[o + 2]
        best = 0
        best_d = 10 ** 9
        for s_idx, (sr, sg, sb) in enumerate(stops_rgb):
            dr, dg, db = r - sr, g - sg, b - sb
            d = dr * dr + dg * dg + db * db
            if d < best_d:
                best_d = d
                best = s_idx
        out[i] = best / max_idx
    return out


def _build_grid_from_tones(
    tones: List[float],
    columns: int,
    rows: int,
    rgba: bytearray,
    charset_str: str,
    cell_aspect: float,
    background: str,
    glyph_order: str = 'tone',
) -> AsciiGrid:
    glyphs = list(charset_str)
    g_max = max(0, len(glyphs) - 1)
    visible = glyphs[1:] if (len(glyphs) > 1 and glyphs[0] == ' ') else [g for g in glyphs if g != ' ']
    vis_len = max(1, len(visible))
    row_step = int(vis_len * 0.38) + 1
    lines: List[str] = []
    colors = bytearray(columns * rows * 3)

    for y in range(rows):
        chars: List[str] = []
        row_off = y * columns
        for x in range(columns):
            k = row_off + x
            t = _clamp01(tones[k])
            if glyph_order == 'scatter':
                if t <= 0.008:
                    ch = ' '
                else:
                    ch = visible[min(vis_len - 1, int(math.floor(_cell_hash(x, y) * vis_len)))]
            elif glyph_order == 'text':
                ch = ' ' if t <= 0.015 else visible[(x + y * row_step) % vis_len]
            else:
                gi = min(g_max, max(0, js_round(t * g_max))) if g_max > 0 else 0
                ch = glyphs[gi] if gi < len(glyphs) else ' '
            chars.append(ch)
            o = k * 4
            c = k * 3
            colors[c] = rgba[o]
            colors[c + 1] = rgba[o + 1]
            colors[c + 2] = rgba[o + 2]
        lines.append(''.join(chars))
    return AsciiGrid(columns, rows, lines, bytes(colors), background, cell_aspect)


def _mean_subcell_2x4(sub_tones: List[float], columns: int, rows: int) -> List[float]:
    sw = columns * 2
    out = [0.0] * (columns * rows)
    for r in range(rows):
        sy_base = r * 4
        row_off = r * columns
        for c in range(columns):
            sx_base = c * 2
            s = 0.0
            for sy in range(4):
                s_row = (sy_base + sy) * sw + sx_base
                s += sub_tones[s_row] + sub_tones[s_row + 1]
            out[row_off + c] = s * 0.125
    return out


def _build_subcell_mark_grid(
    sub_tones: List[float],
    columns: int,
    rows: int,
    cell_rgba: bytearray,
    mark: str,
    cell_aspect: float,
    background: str,
) -> AsciiGrid:
    sw = columns * 2
    table = OCTANT_MAP if mark == 'octant' else BRAILLE_MAP
    b8 = [bayer(i & 7, i >> 3, 8) + 0.5 for i in range(64)]
    lines: List[str] = []
    colors = bytearray(columns * rows * 3)
    for r in range(rows):
        sy_base = r * 4
        chars: List[str] = []
        for c in range(columns):
            bits = 0
            sx_base = c * 2
            for sy in range(4):
                s_row = (sy_base + sy) * sw + sx_base
                by = (sy_base + sy) & 7
                for sx in range(2):
                    v = _clamp01(sub_tones[s_row + sx])
                    if v <= 0.01:
                        continue
                    th = b8[(by << 3) | ((sx_base + sx) & 7)]
                    if v > th:
                        bits |= 1 << (sy * 2 + sx)
            chars.append(table[bits])
            k = r * columns + c
            o = k * 4
            ci = k * 3
            colors[ci] = cell_rgba[o]
            colors[ci + 1] = cell_rgba[o + 1]
            colors[ci + 2] = cell_rgba[o + 2]
        lines.append(''.join(chars))
    return AsciiGrid(columns, rows, lines, bytes(colors), background, cell_aspect)


def _resample_nearest_rgba(src: bytes, sw: int, sh: int, dw: int, dh: int) -> bytearray:
    if sw == dw and sh == dh:
        return bytearray(src)
    dst = bytearray(dw * dh * 4)
    sx_map = [min(sw - 1, (x * sw) // dw) * 4 for x in range(dw)]
    for y in range(dh):
        sy = min(sh - 1, (y * sh) // dh)
        s_row = sy * sw * 4
        d_row = y * dw * 4
        for x, sx4 in enumerate(sx_map):
            si = s_row + sx4
            di = d_row + x * 4
            dst[di:di + 4] = src[si:si + 4]
    return dst


def _rasterize_dot_grid(
    tones: List[float],
    cell_rgba: bytearray,
    cols: int,
    rows: int,
    pixel_w: int,
    pixel_h: int,
    ground_rgb: RgbTuple,
    dot_scale: float = 0.68,
) -> bytearray:
    out = bytearray(bytes((ground_rgb[0], ground_rgb[1], ground_rgb[2], 255)) * (pixel_w * pixel_h))
    cw = pixel_w / max(1, cols)
    ch = pixel_h / max(1, rows)
    max_r = min(cw, ch) * 0.5 * dot_scale
    for r in range(rows):
        cy = (r + 0.5) * ch
        y0 = max(0, math.floor(r * ch))
        y1 = min(pixel_h, math.ceil((r + 1) * ch))
        for c in range(cols):
            k = r * cols + c
            tone = _clamp01(tones[k])
            if tone <= 0.008:
                continue
            rad = math.sqrt(tone) * max_r
            if rad < 0.25:
                continue
            cx = (c + 0.5) * cw
            x0 = max(0, math.floor(c * cw))
            x1 = min(pixel_w, math.ceil((c + 1) * cw))
            cr, cg, cb = cell_rgba[k * 4], cell_rgba[k * 4 + 1], cell_rgba[k * 4 + 2]
            for py in range(y0, y1):
                dy = py + 0.5 - cy
                row_off = py * pixel_w
                for px in range(x0, x1):
                    dist = math.hypot(px + 0.5 - cx, dy)
                    cov = _clamp01(0.5 + rad - dist)
                    if cov <= 0.0:
                        continue
                    o = (row_off + px) * 4
                    inv = 1.0 - cov
                    out[o] = js_round(out[o] * inv + cr * cov)
                    out[o + 1] = js_round(out[o + 1] * inv + cg * cov)
                    out[o + 2] = js_round(out[o + 2] * inv + cb * cov)
    return out


class BackgroundFrame(dict):
    """Result object returned by `render_background_frame()`.
    Supports both dict indexing (`frame['grid']`, `frame['rgba']`, `frame['png']`, `frame['svg']`,
    `frame['ansi']`, `frame['text']`, `frame['width']`, `frame['height']`) and attribute/method access
    (`.grid`, `.rgba`, `.width`, `.height`, `.to_png()`, `.to_svg()`, `.to_ansi()`, `.to_text()`).
    Pixel/encoded payloads are computed lazily on first access and cached."""

    _LAZY_KEYS = ('rgba', 'text', 'ansi', 'svg', 'png')

    def __init__(
        self,
        *,
        preset: str,
        finish: str,
        palette: Tuple[str, ...],
        grid: AsciiGrid,
        width: int,
        height: int,
        ground_hex: str,
        rgba_builder: Callable[[], bytes],
    ):
        super().__init__(
            preset=preset,
            finish=finish,
            palette=palette,
            grid=grid,
            width=width,
            height=height,
        )
        self._ground_hex = ground_hex
        self._rgba_builder = rgba_builder
        self._cache: Dict[str, Any] = {}

    def _compute(self, key: str) -> Any:
        if key in self._cache:
            return self._cache[key]
        if key == 'rgba':
            val = self._rgba_builder()
        elif key == 'text':
            val = grid_to_text(self['grid'])
        elif key == 'ansi':
            val = grid_to_ansi(self['grid'], color='truecolor')
        elif key == 'svg':
            val = grid_to_svg(self['grid'], background=self._ground_hex)
        elif key == 'png':
            val = encode_png(self._compute('rgba'), self['width'], self['height'])
        else:
            raise KeyError(key)
        self._cache[key] = val
        return val

    def __getitem__(self, key: str) -> Any:
        if key in self._LAZY_KEYS:
            return self._compute(key)
        return super().__getitem__(key)

    def get(self, key: str, default: Any = None) -> Any:
        if key in self._LAZY_KEYS:
            return self._compute(key)
        return super().get(key, default)

    def __contains__(self, key: object) -> bool:
        return (key in self._LAZY_KEYS) or super().__contains__(key)

    def keys(self):
        return list(super().keys()) + list(self._LAZY_KEYS)

    def items(self):
        return [(k, self[k]) for k in self.keys()]

    def values(self):
        return [self[k] for k in self.keys()]

    @property
    def preset(self) -> str:
        return super().__getitem__('preset')

    @property
    def finish(self) -> str:
        return super().__getitem__('finish')

    @property
    def palette(self) -> Tuple[str, ...]:
        return super().__getitem__('palette')

    @property
    def grid(self) -> AsciiGrid:
        return super().__getitem__('grid')

    @property
    def width(self) -> int:
        return super().__getitem__('width')

    @property
    def height(self) -> int:
        return super().__getitem__('height')

    @property
    def rgba(self) -> bytes:
        return self._compute('rgba')

    @property
    def text(self) -> str:
        return self._compute('text')

    @property
    def ansi(self) -> str:
        return self._compute('ansi')

    @property
    def svg(self) -> str:
        return self._compute('svg')

    @property
    def png(self) -> bytes:
        return self._compute('png')

    def to_text(self) -> str:
        return self._compute('text')

    def to_ansi(self, *, color: Optional[str] = 'truecolor') -> str:
        if color == 'truecolor':
            return self._compute('ansi')
        return grid_to_ansi(self.grid, color=color)

    def to_svg(self, **options) -> str:
        if not options:
            return self._compute('svg')
        return grid_to_svg(self.grid, **{'background': self._ground_hex, **options})

    def to_html(self, **options) -> str:
        return grid_to_html(self.grid, **{'background': self._ground_hex, **options})

    def to_png(self) -> bytes:
        return self._compute('png')

    def to_gif(self, *, delay_cs: int = 10) -> bytes:
        return encode_gif([self.rgba], self.width, self.height, delay_cs=delay_cs, loop=False)


def render_background_frame(
    preset: str,
    width: int = 640,
    height: int = 360,
    time: float = 0.0,
    seed: Union[int, float, str] = 0.0,
    finish: Optional[str] = None,
    palette: Optional[Union[str, Sequence[str]]] = None,
    mark: Optional[str] = None,
    charset: Optional[str] = None,
    dither: Any = None,
    *,
    cols: Optional[int] = None,
    rows: Optional[int] = None,
    frame: Optional[int] = None,
    fps: float = 30.0,
    speed: Optional[float] = None,
    cell_size: int = 8,
    glyph_order: Optional[str] = None,
    text: Optional[str] = None,
    texture: Optional[str] = None,
    contrast: Optional[float] = None,
    brightness: Optional[float] = None,
    gamma: Optional[float] = None,
    dither_algorithm: Optional[str] = None,
    dither_color_space: str = 'oklab',
    cell_aspect: Optional[float] = None,
    background: Optional[str] = None,
    format: Optional[str] = None,
) -> Union[BackgroundFrame, AsciiGrid, bytes, str]:
    """Deterministically renders a single frame of any of the 25 curated Asciify backgrounds
    in pure Python (zero DOM, zero WebGL, zero external dependencies).

    By default (`format=None`) returns a `BackgroundFrame` (dict & attribute interface with
    `.grid`, `.rgba`, `.width`, `.height`, `.to_png()`, `.to_svg()`, `.to_ansi()`, `.to_text()`).
    Pass `format='grid'|'rgba'|'png'|'svg'|'text'|'ansi'|'html'` to return that payload directly.
    """
    spec = _resolve_preset(preset)

    if finish is not None:
        fin = finish.strip().lower()
        if fin not in BACKGROUND_FRAME_FINISHES:
            raise ValueError(f'Unknown finish {finish!r}; choose from: {", ".join(BACKGROUND_FRAME_FINISHES)}')
    else:
        fin = spec.finish
        if spec.is_shader:
            if mark == 'dot':
                fin = 'halftone'
            elif (charset or mark in ('braille', 'octant')) and spec.finish in ('grain', 'gradient', 'halftone'):
                fin = 'hybrid'

    is_luxury = fin in ('mercury', 'prism', 'foil', 'silk')
    shader_chars = fin in ('ascii', 'hybrid') or is_luxury

    effective_mark = (
        mark.strip().lower().replace('_', '-')
        if isinstance(mark, str) and mark.strip()
        else ('glyph' if charset else ('glyph' if (shader_chars and spec.mark == 'dot') else (spec.mark or 'glyph')))
    )
    if effective_mark not in BACKGROUND_FRAME_MARKS:
        raise ValueError(f'Unknown mark {effective_mark!r}; choose from: {", ".join(BACKGROUND_FRAME_MARKS)}')
    is_subcell = effective_mark in ('braille', 'octant')

    if glyph_order is not None:
        eff_glyph_order = glyph_order
    elif spec.glyph_order == 'scatter':
        eff_glyph_order = 'tone' if texture == 'ramp' else 'scatter'
    elif texture == 'letters' and effective_mark == 'glyph':
        eff_glyph_order = 'scatter'
    else:
        eff_glyph_order = 'tone'

    if charset:
        cs_key = charset.strip().lower()
        if cs_key == 'classic':
            raw_charset = CHARACTER_SETS['standard']
        else:
            raw_charset = resolve_charset(charset) or charset
    elif spec.id == 'wordField' and text and text.strip():
        clean_word = re.sub(r'\s+', '', text).upper()
        raw_charset = f' {clean_word}' if eff_glyph_order == 'text' else f' .,:-+{clean_word}'
    elif eff_glyph_order == 'text' and text and text.strip():
        _stripped = re.sub(r'\s+', '', text)
        raw_charset = f" {_stripped}"
    elif effective_mark in _MARK_CHARSETS:
        raw_charset = _MARK_CHARSETS[effective_mark]
    elif spec.glyph_order == 'scatter' and texture == 'ramp':
        raw_charset = _SIM_RAMP
    elif eff_glyph_order == 'scatter' and spec.glyph_order != 'scatter':
        raw_charset = _SCATTER_LETTERS
    else:
        raw_charset = resolve_charset(spec.charset) or spec.charset
    charset_str = raw_charset or ' .:-=+*#%@'

    eff_aspect = (
        float(cell_aspect)
        if isinstance(cell_aspect, (int, float)) and math.isfinite(cell_aspect) and cell_aspect > 0
        else (2.0 if is_subcell else (1.0 if (is_wide_charset(charset_str) or effective_mark in _SQUARE_MARKS) else 2.0))
    )

    eff_fps = float(fps) if (isinstance(fps, (int, float)) and math.isfinite(fps) and fps > 0) else 30.0
    if frame is not None and time == 0.0:
        raw_time = float(frame) / eff_fps
    else:
        raw_time = float(time) if math.isfinite(float(time)) else 0.0
    eff_speed = float(speed) if (speed is not None and math.isfinite(float(speed))) else spec.speed
    sim_time = raw_time * eff_speed
    seed_num = _hash_seed(seed)

    custom_bg_rgb = _parse_hex_rgb(background) if background else None
    custom_bg_light = (
        0.299 * custom_bg_rgb[0] + 0.587 * custom_bg_rgb[1] + 0.114 * custom_bg_rgb[2] > 140.0
        if custom_bg_rgb is not None
        else False
    )
    default_pal_name = (
        ('paper' if custom_bg_light else 'obsidian')
        if fin == 'plain'
        else (spec.palette if spec.is_shader else 'thermal-violet')
    )
    palette_hex = _resolve_palette_stops(palette, default_pal_name)
    stops_rgb = tuple(_parse_hex_rgb(c) for c in palette_hex)
    ground_hex = background if background else (palette_hex[0] if palette_hex else '#0b0b0a')
    ground_rgb = _parse_hex_rgb(ground_hex)
    ground_tone = 'light' if (0.299 * ground_rgb[0] + 0.587 * ground_rgb[1] + 0.114 * ground_rgb[2] > 140.0) else 'dark'
    ink_rgb = stops_rgb[-1] if stops_rgb else (240, 240, 240)

    def_contrast = spec.contrast if spec.contrast is not None else 1.0
    def_brightness = spec.brightness if spec.brightness is not None else 0.0
    def_gamma = 1.0
    if spec.id == 'fluid':
        def_contrast = 1.05 if fin != 'plain' else _FLUID_CONTRAST
        def_brightness = 0.0 if fin != 'plain' else (
            (0.5 - 128.0 / 255.0) * (_FLUID_CONTRAST - 1.0) - 0.5 / max(1, len(charset_str) - 1)
        )
    elif spec.id == 'zine' and effective_mark == 'glyph' and fin == 'plain':
        def_contrast = 0.96
        def_brightness = -0.05
    elif spec.glyph_order == 'scatter' and texture == 'ramp':
        def_brightness = -0.03
        def_gamma = 1.8
    elif (not spec.is_shader) and fin != 'plain':
        def_contrast = max(1.08, def_contrast)
        def_brightness = max(0.02, def_brightness)

    eff_contrast = _clamp(float(contrast), 0.0, 4.0) if contrast is not None else def_contrast
    eff_brightness = _clamp(float(brightness), -1.0, 1.0) if brightness is not None else def_brightness
    eff_gamma = _clamp(float(gamma), 0.1, 5.0) if gamma is not None else def_gamma

    cell_px = max(2, min(256, js_round(float(cell_size))))
    opt_w = max(2, js_round(float(width))) if width else None
    opt_h = max(2, js_round(float(height))) if height else None
    eff_cols = max(2, js_round(float(cols))) if cols else max(4, js_round((opt_w or 640) / cell_px))
    eff_rows = max(2, js_round(float(rows))) if rows else max(4, js_round((opt_h or 360) / (cell_px * eff_aspect)))
    pixel_w = opt_w if opt_w is not None else max(2, eff_cols * cell_px)
    pixel_h = opt_h if opt_h is not None else max(2, js_round(eff_rows * cell_px * eff_aspect))

    def build_cell_grid(grid_fin: str, lift_hybrid_ink: bool = False) -> AsciiGrid:
        if is_subcell:
            sub_tones = _evaluate_tones(spec, eff_cols * 2, eff_rows * 4, pixel_w, pixel_h, sim_time, seed_num, fin, eff_contrast, eff_brightness, eff_gamma)
            eff_tones = _mean_subcell_2x4(sub_tones, eff_cols, eff_rows)
            cell_rgba = _shade_finish_rgba(eff_tones, eff_cols, eff_rows, stops_rgb, grid_fin, sim_time, seed_num, None, custom_bg_rgb)
            _maybe_apply_dither(cell_rgba, eff_cols, eff_rows, palette_hex, dither, dither_algorithm, dither_color_space, sim_time)
            g = _build_subcell_mark_grid(sub_tones, eff_cols, eff_rows, cell_rgba, effective_mark, eff_aspect, ground_tone)
        else:
            grid_tones = _evaluate_tones(spec, eff_cols, eff_rows, pixel_w, pixel_h, sim_time, seed_num, fin, eff_contrast, eff_brightness, eff_gamma)
            grid_rgba = _shade_finish_rgba(grid_tones, eff_cols, eff_rows, stops_rgb, grid_fin, sim_time, seed_num, None, custom_bg_rgb)
            did_dither = _maybe_apply_dither(grid_rgba, eff_cols, eff_rows, palette_hex, dither, dither_algorithm, dither_color_space, sim_time)
            eff_tones = _tones_from_dithered_rgba(grid_rgba, stops_rgb) if did_dither else grid_tones
            g = _build_grid_from_tones(eff_tones, eff_cols, eff_rows, grid_rgba, charset_str, eff_aspect, ground_tone, eff_glyph_order)

        if lift_hybrid_ink and g.colors is not None:
            lifted = bytearray(g.colors)
            for k, t_val in enumerate(eff_tones):
                t_col = _clamp01(t_val)
                lr, lg, lb = _sample_stops(stops_rgb, min(1.0, max(0.25, t_col + 0.22)))
                hi_mix = _smoothstep(0.42, 0.92, t_col) * 0.62
                c3 = k * 3
                lifted[c3] = js_round(lr * (1.0 - hi_mix) + ink_rgb[0] * hi_mix)
                lifted[c3 + 1] = js_round(lg * (1.0 - hi_mix) + ink_rgb[1] * hi_mix)
                lifted[c3 + 2] = js_round(lb * (1.0 - hi_mix) + ink_rgb[2] * hi_mix)
            return AsciiGrid(g.columns, g.rows, g.lines, bytes(lifted), g.background, g.cell_aspect, g.backgrounds, g.alpha)
        return g

    primary_grid = build_cell_grid(fin)

    def build_rgba() -> bytes:
        if fin == 'plain' and effective_mark == 'dot':
            grid_tones = _evaluate_tones(spec, eff_cols, eff_rows, pixel_w, pixel_h, sim_time, seed_num, fin, eff_contrast, eff_brightness, eff_gamma)
            grid_rgba = _shade_finish_rgba(grid_tones, eff_cols, eff_rows, stops_rgb, 'plain', sim_time, seed_num, None, custom_bg_rgb)
            did_dither = _maybe_apply_dither(grid_rgba, eff_cols, eff_rows, palette_hex, dither, dither_algorithm, dither_color_space, sim_time)
            eff_tones = _tones_from_dithered_rgba(grid_rgba, stops_rgb) if did_dither else grid_tones
            return bytes(_rasterize_dot_grid(eff_tones, grid_rgba, eff_cols, eff_rows, pixel_w, pixel_h, ground_rgb))

        if fin in ('plain', 'ascii', 'hybrid'):
            cell_grid = build_cell_grid('plain' if fin == 'plain' else 'gradient', lift_hybrid_ink=(fin == 'hybrid'))
            cell_h = max(8, js_round(pixel_h / max(1, eff_rows)))
            if fin == 'hybrid':
                g_data, gw, gh = rasterize_grid(cell_grid, font_size=cell_h, background=None, ink=ink_rgb, color=True)
                glyph_layer = _resample_nearest_rgba(g_data, gw, gh, pixel_w, pixel_h)
                bg_tones = _evaluate_tones(spec, pixel_w, pixel_h, pixel_w, pixel_h, sim_time, seed_num, fin, eff_contrast, eff_brightness, eff_gamma)
                bg_layer = _shade_finish_rgba(bg_tones, pixel_w, pixel_h, stops_rgb, 'gradient', sim_time, seed_num, None, custom_bg_rgb)
                _maybe_apply_dither(bg_layer, pixel_w, pixel_h, palette_hex, dither, dither_algorithm, dither_color_space, sim_time)
                out_rgba = bytearray(pixel_w * pixel_h * 4)
                for i in range(0, len(out_rgba), 4):
                    ga = glyph_layer[i + 3]
                    if ga == 0:
                        out_rgba[i:i + 4] = bg_layer[i:i + 4]
                    else:
                        ink_mix = (ga / 255.0) * 0.85
                        inv = 1.0 - ink_mix
                        out_rgba[i] = js_round(bg_layer[i] * inv + glyph_layer[i] * ink_mix)
                        out_rgba[i + 1] = js_round(bg_layer[i + 1] * inv + glyph_layer[i + 1] * ink_mix)
                        out_rgba[i + 2] = js_round(bg_layer[i + 2] * inv + glyph_layer[i + 2] * ink_mix)
                        out_rgba[i + 3] = 255
                return bytes(out_rgba)
            r_data, rw, rh = rasterize_grid(cell_grid, font_size=cell_h, background=ground_rgb, ink=ink_rgb, color=True)
            return bytes(_resample_nearest_rgba(r_data, rw, rh, pixel_w, pixel_h))

        if is_luxury:
            cell_grid = build_cell_grid('gradient')
            cell_h = max(8, js_round(pixel_h / max(1, eff_rows)))
            m_data, mw, mh = rasterize_grid(cell_grid, font_size=cell_h, background=(0, 0, 0), ink=(255, 255, 255), color=False)
            resampled = _resample_nearest_rgba(m_data, mw, mh, pixel_w, pixel_h)
            glyph_mask = bytes(resampled[0::4])
            pix_tones = _evaluate_tones(spec, pixel_w, pixel_h, pixel_w, pixel_h, sim_time, seed_num, fin, eff_contrast, eff_brightness, eff_gamma)
            return bytes(_shade_finish_rgba(pix_tones, pixel_w, pixel_h, stops_rgb, fin, sim_time, seed_num, glyph_mask, custom_bg_rgb))

        pix_tones = _evaluate_tones(spec, pixel_w, pixel_h, pixel_w, pixel_h, sim_time, seed_num, fin, eff_contrast, eff_brightness, eff_gamma)
        rgba = _shade_finish_rgba(pix_tones, pixel_w, pixel_h, stops_rgb, fin, sim_time, seed_num, None, custom_bg_rgb)
        _maybe_apply_dither(rgba, pixel_w, pixel_h, palette_hex, dither, dither_algorithm, dither_color_space, sim_time)
        return bytes(rgba)

    result = BackgroundFrame(
        preset=spec.id,
        finish=fin,
        palette=palette_hex,
        grid=primary_grid,
        width=pixel_w,
        height=pixel_h,
        ground_hex=ground_hex,
        rgba_builder=build_rgba,
    )

    if format is None:
        return result
    fmt = format.strip().lower()
    if fmt == 'grid':
        return result.grid
    if fmt == 'rgba':
        return result.rgba
    if fmt == 'png':
        return result.to_png()
    if fmt == 'svg':
        return result.to_svg()
    if fmt == 'text':
        return result.to_text()
    if fmt == 'ansi':
        return result.to_ansi()
    if fmt == 'html':
        return result.to_html()
    raise ValueError(f'Unknown format {format!r}; choose from: grid, rgba, png, svg, text, ansi, html')


__all__ = (
    'BACKGROUND_FRAME_FINISHES',
    'BACKGROUND_FRAME_MARKS',
    'BACKGROUND_FRAME_PRESETS',
    'BACKGROUND_GROUPS',
    'BackgroundFrame',
    'render_background_frame',
)
