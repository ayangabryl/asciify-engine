# Port of engine/src/headless/unicode-shapes.ts
#
# Perceptual 3x5 shape-matched Japanese Kanji & Katakana rendering (zero runtime dependencies).
# Matches each cell's 15-dimensional 3x5 sub-cell stroke distribution + tone against measured Hiragino Sans
# stroke geometry with serpentine Floyd-Steinberg tone error diffusion.
import math
from array import array
from base64 import b64decode
from dataclasses import dataclass
from typing import Any, Optional, Tuple

from .._js import js_pow, js_round, to_uint8
from ..diagram.width import graphemes
from .grid import _BAYER8, AsciiGrid, _f32, _finite, _get, _read_pixels, clamp01, levels_of

UNICODE_SHAPE_PRESETS: Tuple[str, ...] = ('kanji', 'katakana')


@dataclass(frozen=True)
class UnicodeShapePreset:
    name: str
    chars: Tuple[str, ...]
    coverage: bytes
    ink: Tuple[float, ...]
    cell_aspect: float
    font: str


_RAW_UNICODE_SHAPES = {
    'kanji': {
        'chars': ' 一丨丿丶乙二三八人十丁厂力刀口山川土工大中日月木水火田目白石竹米糸車金門雨雲森霧小本長間語書曜驚',
        'coverage': (
            'AAAAAAAAAAAAAAAAAAAAAAAALEksAQABAAAAAAAAABYAADYAADYAADYAABsAABAEADYBADsABkQAGgQAAAAAAC8AAEwAAAgAAAAA'
            'DyQJE2cXEjcAPgM4E0gTAAAAIVkfAAAAK0krChAKDyQPFTMVF1gXCg8KJkAmADwAAl8BIy4iRQBECgAJABUAAEAAAGQAHkgkIwAi'
            'ABoAADYAN3o3ADYAAB4AM1QzATYBADYAATcAAiwAG0kqNgsHNAAAOAAADQAAABgAKXUrADUyHCg0HiMYJEkjBTs2ADc0NR04ERsN'
            'FS8VPSQ9NQA1R1NIDQANABYAHzUfMzUzPVI9JCklFw4WNDMzNDMzOjEzDgARABYAATMBInQjATMBLUgtAQABKHkoADYAF1MXGysb'
            'ABQAM3gzAV0BF1QfJQAkABcANnM2R21IEzkTABwAHFEbMwA0PlE+OSw5FyAXD0kWMVE5NDI3OSQ1GBgYAB4AMIowEoQPOjM6ABUA'
            'ABUALlAoD5QQQTdFAS8BABYAITglKV8eE18XJgAnJ0wnMDAxR25IPVE9GyAbHFEbPlA9PUk8OjQ6GCAXABkAOlk5QFFAMwg0I0Aj'
            'Lk4uAzMBSFw8NlZACgsREhUAUHI/OiEzJwwzEh8UDx0PIkkhMLQvQkhEABUAABYAH3AIL4tPJ0UwFBsVARcBRaRFO2c7R6VIABoA'
            'ACQAL3QuP4tAIUkcKkooIzgkRHZFRTZFMAAwFwcmMVQxNG4zQGhCP2RAFRkkH04eUYVQLnYuMHlFIjkaARUBO6o3V2dSUXFEGRoR'
            'G00cVJRUUIlFVYdPHCYbABkAFTEWMzE1LjEuCDcAABoANIQ0F20UQ2ZEACAAFT4gNF4nVXFFL00lNx81KDUoVHZUN2E2M4swIRYz'
            'KDsuQV4wP1pIQV5BN0w3GEQbQYBTRoNIPXY/JjgoJjUsTWdXXmVHXXZMDEAxM0kjWH1JOX86P4FAKDQw'
        ),
        'ink': (
            0.0, 0.0427, 0.0553, 0.0623, 0.0343, 0.1334, 0.0914, 0.1225, 0.1123, 0.1025, 0.1037, 0.1036, 0.0874,
            0.1406, 0.1475, 0.1585, 0.1595, 0.1451, 0.1239, 0.1263, 0.143, 0.1624, 0.1778, 0.1759, 0.1611, 0.1575,
            0.138, 0.2199, 0.2033, 0.1783, 0.1805, 0.1594, 0.1834, 0.1733, 0.2309, 0.2098, 0.1924, 0.2451, 0.2607,
            0.2376, 0.2943, 0.1238, 0.1787, 0.2264, 0.2534, 0.2582, 0.2728, 0.2829, 0.2836,
        ),
        'cell_aspect': 1.05,
        'font': '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif',
    },
    'katakana': {
        'chars': ' ･ｰﾉﾚﾄｲﾆﾘｼﾂﾐｸｹｺｻｾｿﾀﾁﾃﾅﾇﾈﾊﾋﾌﾍﾎﾏﾑﾒﾓﾔﾕﾖﾗﾙﾛﾜｦﾝｶｷｽｴｵｱ',
        'coverage': (
            'AAAAAAAAAAAAAAAAAAAAAAAAADEAACAAAAAAAAAAAAAABykMBiQKAAAAAAAAAAAAACkVAEkABkoAAAAAAAAAAD0AAEUcAIoIAAIA'
            'AAQAAEEAAHwRAEEFAAoAAAAAADEWDnYAAEAAAAoAAAAAAEwHAAAAC08VAAAAAAoCAGoVAFcRAFAAAAEAAAAAADIPCEUrBF8AAQIA'
            'AAAADmA1AE0XAEwAAAAAAAAAAE0HAFECAl4LAAECAAYAAGocCVUSAFAAAAgAAAEAAHAXEVwAAE0AAAYAAAAAAlYjABgpBFgmAAAA'
            'ABEADZwXAG8AAEgAAAEAAAAAAFkUDX8eAGQPAAAAAAAACEEtAE4OAEwAAAEAAAkAAGcmCnMXAFEAAAsAAAAAAmoIC3QWAEoAAAgA'
            'AAAAAEYIC3YUAEoAAAEAAAgABVwKBVsKAEkAAAAAAAAAAWEbAHcBBGMKAAAAAAgAA3ILAXoFD1EaAA4AAAAAAHMAAHkNGCwuAAAA'
            'AAAAAFAKAHAAAHARAAEAAAAAB1cnADoMAFAAAAAAAAAAAEgAHGYIAQUoAAAAAAQACnITAYUVGFkuAAwAAAAAClMuAHsEAD8AAAAA'
            'AAEAAEQAAG0IEX45AAADAAAAAEkJAHoACVcTAQEAAAAABGwNC3QUAE8RAAAAAAUACHYoBmcWAD8AAAwAAAAAAGcBAEEADWQVAAAA'
            'AAAABFcgAVolBlkkAAAAAAAABGQKBEMjAFAAAAAAAAAAAHQAAH0XFYgiAgMAAAAAEF0mFjI2F2s2AAAAAAAAEmcwCTUgAEoAAAAA'
            'AAAABVUuAXcNAE4AAAAAAAAABzYeADgYCEwAAAAAAAMACHMPAUw0CmMoAw0BAAMABnIJCG8UBkwAAA4AAAAAAG4DAF0AEkspAAAA'
            'AAAAAmQMAEAADGQVAAAAAAIAB3YVAHcAD2MAAAwAAAAAB2EwAF4EBz8AAAAA'
        ),
        'ink': (
            0.0, 0.021, 0.0293, 0.0563, 0.0803, 0.0756, 0.0727, 0.0509, 0.0846, 0.0753, 0.0888, 0.0725, 0.0892,
            0.0855, 0.0831, 0.103, 0.1033, 0.0751, 0.1022, 0.0904, 0.0792, 0.0771, 0.0939, 0.1045, 0.0948, 0.087,
            0.0741, 0.0668, 0.1235, 0.0863, 0.1014, 0.0837, 0.0962, 0.098, 0.0794, 0.0999, 0.079, 0.1205, 0.1197,
            0.0879, 0.0911, 0.0666, 0.114, 0.096, 0.0892, 0.0814, 0.1028, 0.084,
        ),
        'cell_aspect': 1.85,
        'font': '"Hiragino Sans", "Noto Sans JP", ui-monospace, monospace',
    },
}

_PRESET_CACHE = {}

_TO_LIN = _f32(256)
for _i in range(256):
    _c = _i / 255
    _TO_LIN[_i] = _c / 12.92 if _c <= 0.04045 else js_pow((_c + 0.055) / 1.055, 2.4)
_LIN = _TO_LIN.tolist()


def _to_srgb_byte(v: float) -> int:
    s = v * 12.92 if v <= 0.0031308 else 1.055 * js_pow(max(0.0, v), 1 / 2.4) - 0.055
    return max(0, min(255, js_round(255 * s)))


def get_unicode_shape_preset(name: str) -> UnicodeShapePreset:
    """Returns the measured 3×5 stroke-shape preset for `'kanji'` or `'katakana'`."""
    cached = _PRESET_CACHE.get(name)
    if cached is not None:
        return cached
    raw = _RAW_UNICODE_SHAPES.get(name)
    if raw is None:
        raise ValueError(f'Unknown unicode shape preset: {name!r}')
    ink_f32 = array('f', raw['ink'])
    preset = UnicodeShapePreset(
        name=name,
        chars=tuple(raw['chars']),
        coverage=b64decode(raw['coverage']),
        ink=tuple(ink_f32.tolist()),
        cell_aspect=raw['cell_aspect'],
        font=raw['font'],
    )
    _PRESET_CACHE[name] = preset
    return preset


def to_unicode_shape_grid(
    pixels: Any,
    columns: Optional[float] = None,
    rows: Optional[float] = None,
    *,
    preset: str = 'kanji',
    cell_aspect: Optional[float] = None,
    background: str = 'dark',
    levels: str = 'auto',
    contrast: Optional[float] = 1.12,
    brightness: Optional[float] = 0,
    gamma: Optional[float] = 1,
    sharpness: Optional[float] = 1.8,
    dither: Any = 'diffuse',
    previous: Optional[AsciiGrid] = None,
    color: bool = False,
    cols: Optional[float] = None,
) -> AsciiGrid:
    """Converts any RGBA/RGB/grey pixel buffer into a 3×5 shape-matched Japanese Kanji or Katakana `AsciiGrid`."""
    data, width, height, channels = _read_pixels(pixels, 'to_unicode_shape_grid')
    preset_name = preset or 'kanji'
    p_obj = get_unicode_shape_preset(preset_name)
    raw_cols = columns if columns is not None else cols
    columns = js_round(_finite(raw_cols, 56 if preset_name == 'kanji' else 80, 1, 2000))
    cell_aspect = _finite(cell_aspect, p_obj.cell_aspect, 0.25, 8)
    rows = js_round(_finite(rows, max(1, js_round((columns * (height / width)) / cell_aspect)), 1, 2000))
    light = background == 'light'
    contrast = _finite(contrast, 1.12, 0, 3)
    brightness = _finite(brightness, 0, -1, 1)
    gamma = _finite(gamma, 1, 0.1, 5)
    sharpness = _finite(sharpness, 1.8, 1, 3.5)
    dither_mode = 'none' if (dither is False or dither == 'none') else 'ordered' if dither == 'ordered' else 'diffuse'
    use_color = bool(color)

    pw = columns * 3
    ph = rows * 5
    n_sub = pw * ph
    sub_luma = _f32(n_sub)
    sub_cnt = _f32(n_sub)
    cell_r = _f32(columns * rows) if use_color else None
    cell_g = _f32(columns * rows) if use_color else None
    cell_b = _f32(columns * rows) if use_color else None
    cell_cnt = _f32(columns * rows) if use_color else None
    ground = 1.0 if light else 0.0
    lin = _LIN

    for y in range(height):
        sy = min(ph - 1, (y * ph) // height)
        cr = min(rows - 1, sy // 5)
        for x in range(width):
            sx = min(pw - 1, (x * pw) // width)
            i = (y * width + x) * channels
            if channels == 1:
                r = g = b = lin[data[i]]
            else:
                r, g, b = lin[data[i]], lin[data[i + 1]], lin[data[i + 2]]
            if channels == 4:
                a = data[i + 3] / 255
                r = r * a + ground * (1 - a)
                g = g * a + ground * (1 - a)
                b = b * a + ground * (1 - a)
            p = sy * pw + sx
            sub_luma[p] += 0.2126 * r + 0.7152 * g + 0.0722 * b
            sub_cnt[p] += 1
            if use_color:
                cc = min(columns - 1, sx // 3)
                ci = cr * columns + cc
                cell_r[ci] += r
                cell_g[ci] += g
                cell_b[ci] += b
                cell_cnt[ci] += 1

    for p in range(n_sub):
        if sub_cnt[p] > 0:
            lum = sub_luma[p] / sub_cnt[p]
        else:
            sx, sy = p % pw, p // pw
            x = min(width - 1, math.floor(((sx + 0.5) * width) / pw))
            y = min(height - 1, math.floor(((sy + 0.5) * height) / ph))
            i = (y * width + x) * channels
            if channels == 1:
                r = g = b = lin[data[i]]
            else:
                r, g, b = lin[data[i]], lin[data[i + 1]], lin[data[i + 2]]
            if channels == 4:
                a = data[i + 3] / 255
                r = r * a + ground * (1 - a)
                g = g * a + ground * (1 - a)
                b = b * a + ground * (1 - a)
            lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        sub_luma[p] = lum * 12.92 if lum <= 0.0031308 else 1.055 * js_pow(lum, 1 / 2.4) - 0.055

    lo, hi = (0, 1) if levels == 'none' else levels_of(sub_luma)
    span = 1 / max(hi - lo, 1e-3)
    inv_gamma = 1 / max(0.05, gamma)
    for p in range(n_sub):
        t = clamp01((sub_luma[p] - lo) * span)
        t = clamp01((t - 0.5) * contrast + 0.5 + brightness)
        if gamma != 1:
            t = js_pow(t, inv_gamma)
        sub_luma[p] = 1 - t if light else t

    g_count = len(p_obj.chars)
    max_ink = max(0.01, max(p_obj.ink))
    g_norm_ink = _f32(g_count)
    g_cov = _f32(g_count * 15)
    max_cov = max(1, max(p_obj.coverage))
    for g in range(g_count):
        g_norm_ink[g] = p_obj.ink[g] / max_ink
        for k in range(15):
            g_cov[g * 15 + k] = p_obj.coverage[g * 15 + k] / max_cov
    g_norm_list = g_norm_ink.tolist()
    g_cov_list = g_cov.tolist()
    sub_list = sub_luma.tolist()

    prev_lines = _get(previous, 'lines') if (previous is not None and _get(previous, 'columns') == columns and _get(previous, 'rows') == rows) else None
    char_index = {ch: idx for idx, ch in enumerate(p_obj.chars)} if prev_lines is not None else None

    err_cur = _f32(columns + 2)
    err_next = _f32(columns + 2)
    target = _f32(15)
    lines = [''] * rows
    colors = bytearray(columns * rows * 3) if use_color else None

    for r in range(rows):
        row_chars = [''] * columns
        prev_row = graphemes(prev_lines[r] if r < len(prev_lines) else '') if prev_lines is not None else None
        rev = dither_mode == 'diffuse' and (r & 1) == 1
        for k in range(columns + 2):
            err_next[k] = 0.0
        for step in range(columns):
            c = (columns - 1 - step) if rev else step
            err = (
                err_cur[c + 1] if dither_mode == 'diffuse'
                else (_BAYER8[(r & 7) * 8 + (c & 7)] - 0.5) * 0.22 if dither_mode == 'ordered'
                else 0.0
            )
            mean = 0.0
            mx = 0.0
            for sy in range(5):
                row_off = (r * 5 + sy) * pw + c * 3
                for sx in range(3):
                    v = clamp01(sub_list[row_off + sx] + err * 0.65)
                    target[sy * 3 + sx] = v
                    mean += v
                    if v > mx:
                        mx = v
            mean /= 15.0
            want_tone = clamp01(mean)
            if mx > 0.04:
                for k in range(15):
                    target[k] = clamp01(mean + (target[k] - mean) * sharpness)
            t_list = target.tolist()
            best_g = 0
            best_cost = math.inf
            for g in range(g_count):
                g_off = g * 15
                shape_err = 0.0
                for k in range(15):
                    d = t_list[k] - g_cov_list[g_off + k]
                    shape_err += d * d
                tone_diff = want_tone - g_norm_list[g]
                cost = shape_err * 0.72 + tone_diff * tone_diff * 6.8
                if cost < best_cost:
                    best_cost = cost
                    best_g = g
            if prev_row is not None and char_index is not None and c < len(prev_row):
                prev_g = char_index.get(prev_row[c])
                if prev_g is not None and prev_g != best_g:
                    g_off = prev_g * 15
                    shape_err = 0.0
                    for k in range(15):
                        d = t_list[k] - g_cov_list[g_off + k]
                        shape_err += d * d
                    tone_diff = want_tone - g_norm_list[prev_g]
                    prev_cost = shape_err * 0.72 + tone_diff * tone_diff * 6.8
                    if prev_cost <= best_cost + 0.18:
                        best_g = prev_g
            row_chars[c] = p_obj.chars[best_g]
            if dither_mode == 'diffuse':
                leftover = max(-0.35, min(0.35, want_tone - g_norm_list[best_g]))
                direction = -1 if rev else 1
                err_cur[c + 1 + direction] += leftover * (7 / 16)
                err_next[c + 1 - direction] += leftover * (3 / 16)
                err_next[c + 1] += leftover * (5 / 16)
                err_next[c + 1 + direction] += leftover * (1 / 16)
            if colors is not None:
                ci = r * columns + c
                if cell_cnt[ci] > 0:
                    cnt = cell_cnt[ci]
                    cr_v = cell_r[ci] / cnt
                    cg_v = cell_g[ci] / cnt
                    cb_v = cell_b[ci] / cnt
                else:
                    nx = min(width - 1, math.floor(((c + 0.5) * width) / columns))
                    ny = min(height - 1, math.floor(((r + 0.5) * height) / rows))
                    ni = (ny * width + nx) * channels
                    if channels == 1:
                        cr_v = cg_v = cb_v = lin[data[ni]]
                    else:
                        cr_v, cg_v, cb_v = lin[data[ni]], lin[data[ni + 1]], lin[data[ni + 2]]
                    if channels == 4:
                        a = data[ni + 3] / 255
                        cr_v = cr_v * a + ground * (1 - a)
                        cg_v = cg_v * a + ground * (1 - a)
                        cb_v = cb_v * a + ground * (1 - a)
                colors[ci * 3] = to_uint8(_to_srgb_byte(cr_v))
                colors[ci * 3 + 1] = to_uint8(_to_srgb_byte(cg_v))
                colors[ci * 3 + 2] = to_uint8(_to_srgb_byte(cb_v))
        lines[r] = ''.join(row_chars)
        err_cur[:] = err_next

    return AsciiGrid(columns, rows, lines, bytes(colors) if colors is not None else None, 'light' if light else 'dark', cell_aspect)


__all__ = ('UNICODE_SHAPE_PRESETS', 'UnicodeShapePreset', 'get_unicode_shape_preset', 'to_unicode_shape_grid')
