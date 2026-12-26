# Port of engine/src/headless/blocks.ts
#
# Sub-cell modes: each character cell holds several pixels as dots or blocks, for the most detail a terminal, a README or a
# text field can show. `braille` 2 by 4 dots a cell, `half` (▀ ▄ █) 1 by 2, `quad` (▖ ▞ ▙ …) 2 by 2, `sextant` (🬀 … 2 by 3,
# Unicode's Symbols for Legacy Computing), and `octant` (𜴀 … 2 by 4 solid blocks, Unicode 16.0 Symbols for Legacy Computing
# Supplement). With `color`, each cell is split by globally optimal OKLab DP into two colours (`colors` and `backgrounds`);
# without, pixels are lit by tone with serpentine Floyd-Steinberg or 8x8 Bayer ordered dithering.
import math
from array import array
from typing import Any, Optional

from .._js import js_cbrt, js_pow, js_round, to_uint8
from .dither import DITHER_ALIASES, STUDIO_DITHER_SET, dither_pixels
from .grid import AsciiGrid, _f32, _finite, _read_pixels, levels_of, resolve_headless_dither_palette

LAYOUT = {'braille': (2, 4), 'half': (1, 2), 'quad': (2, 2), 'sextant': (2, 3), 'octant': (2, 4)}


def _build_braille_map():
    bits = ((0x01, 0x08), (0x02, 0x10), (0x04, 0x20), (0x40, 0x80))
    out = []
    for m in range(256):
        code = 0
        for y in range(4):
            for x in range(2):
                if m & (1 << (y * 2 + x)):
                    code |= bits[y][x]
        out.append(chr(0x2800 + code))
    return tuple(out)


BRAILLE_MAP = _build_braille_map()
HALF_MAP = (' ', '▀', '▄', '█')
QUAD = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'


def _sextants():
    out, code = [], 0x1fb00
    for bits in range(64):
        if bits == 0:
            out.append(' ')
        elif bits == 63:
            out.append('█')
        elif bits == 21:
            out.append('▌')
        elif bits == 42:
            out.append('▐')
        else:
            out.append(chr(code))
            code += 1
    return tuple(out)


SEXTANT = _sextants()

# Unicode 16.0 Block Octants (2x4 solid blocks, bits 0..7 row-major: 1,2 / 4,8 / 16,32 / 64,128).
_OCTANT_EXISTING = {
    0x00: 0x0020, 0x01: 0x1cea8, 0x02: 0x1ceab, 0x03: 0x1fb82,
    0x05: 0x2598, 0x0a: 0x259d, 0x0f: 0x2580, 0x14: 0x1fbe6,
    0x28: 0x1fbe7, 0x3f: 0x1fb85, 0x40: 0x1cea3, 0x50: 0x2596,
    0x55: 0x258c, 0x5a: 0x259e, 0x5f: 0x259b, 0x80: 0x1cea0,
    0xa0: 0x2597, 0xa5: 0x259a, 0xaa: 0x2590, 0xaf: 0x259c,
    0xc0: 0x2582, 0xf0: 0x2584, 0xf5: 0x2599, 0xfa: 0x259f,
    0xfc: 0x2586, 0xff: 0x2588,
}


def _build_octant_map():
    out = []
    code = 0x1cd00
    for bits in range(256):
        existing = _OCTANT_EXISTING.get(bits)
        if existing is not None:
            out.append(chr(existing))
        else:
            out.append(chr(code))
            code += 1
    return tuple(out)


OCTANT_MAP = _build_octant_map()

BAYER = (0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5)
# 8x8 Bayer ordered matrix for smoother ordered Braille / monochrome sextants / octants.
BAYER8 = _f32(64)
for _y in range(8):
    for _x in range(8):
        _q = BAYER[(_y >> 1) * 4 + (_x >> 1)]
        _sub = ((_y & 1) << 1) | (_x & 1)
        _sub_rank = 0 if _sub == 0 else 1 if _sub == 3 else 2 if _sub == 2 else 3
        BAYER8[_y * 8 + _x] = (_q * 4 + _sub_rank + 0.5) / 64
_BAYER8 = BAYER8.tolist()

LINEAR = _f32(256)
for _i in range(256):
    _c = _i / 255
    LINEAR[_i] = _c / 12.92 if _c <= 0.04045 else js_pow((_c + 0.055) / 1.055, 2.4)
_LINEAR = LINEAR.tolist()


def to_srgb(v):
    if v <= 0:
        return 0
    if v >= 1:
        return 255
    return to_uint8(js_round(255 * (v * 12.92 if v <= 0.0031308 else 1.055 * js_pow(v, 1 / 2.4) - 0.055)))


def _lin_rgb_to_oklab(r, g, b, out, off):
    l = js_cbrt(max(0.0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b))
    m = js_cbrt(max(0.0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b))
    s = js_cbrt(max(0.0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b))
    out[off] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    out[off + 1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    out[off + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s


def glyph_of(mode, bits):
    """The character for a cell's lit pixels (bit i is pixel i, row by row)."""
    if mode == 'half':
        return HALF_MAP[bits]
    if mode == 'quad':
        return QUAD[bits]
    if mode == 'sextant':
        return SEXTANT[bits]
    if mode == 'octant':
        return OCTANT_MAP[bits]
    return BRAILLE_MAP[bits]


def _is_studio_dither(dither) -> bool:
    if not isinstance(dither, str):
        return False
    low = dither.strip().lower()
    return low in STUDIO_DITHER_SET or low in DITHER_ALIASES


def _quantize_rgb_buffer_oklab(rgb: bytearray, columns: int, rows: int, pal: tuple) -> None:
    n = columns * rows
    rgba = bytearray(n * 4)
    for i in range(n):
        rgba[i * 4] = rgb[i * 3]
        rgba[i * 4 + 1] = rgb[i * 3 + 1]
        rgba[i * 4 + 2] = rgb[i * 3 + 2]
        rgba[i * 4 + 3] = 255
    dither_pixels(
        rgba, columns, rows,
        algorithm='bayer8',
        palette=pal[0],
        colors=pal[1],
        color_space='oklab',
        linear=True,
        serpentine=True,
        amount=0.0,
        threshold=0.5,
    )
    for i in range(n):
        rgb[i * 3] = rgba[i * 4]
        rgb[i * 3 + 1] = rgba[i * 4 + 1]
        rgb[i * 3 + 2] = rgba[i * 4 + 2]


def to_block_grid(pixels: Any, columns: Optional[float] = None, rows: Optional[float] = None, cell_aspect: Optional[float] = 2,
                  mode: str = 'braille', color: bool = False, background: str = 'dark', dither: Any = None, levels: str = 'auto',
                  threshold: Optional[float] = 0.5, cols: Optional[float] = None, palette: Any = None) -> AsciiGrid:
    """Pixels to a grid of sub-cell characters: `mode` 'braille' (2×4 dots), 'half' (1×2), 'quad' (2×2), 'sextant' (2×3)
    or 'octant' (2×4 solid blocks, Unicode 16.0). Pure and synchronous, like `to_ascii_grid`. `columns` (or alias `cols`)
    defaults to 80; `cell_aspect` defaults to 2. `dither` accepts 'diffuse' (default without colour; serpentine
    Floyd–Steinberg), 'ordered' (8×8 Bayer), False/'none' (plain `threshold`), or any of the 19 OKLab dither engines
    (also honoured when `color=True`)."""
    data, width, height, channels = _read_pixels(pixels, 'to_block_grid')
    mode = mode or 'braille'
    if mode not in LAYOUT:
        raise ValueError(f'unknown block mode {mode!r}')
    sx, sy = LAYOUT[mode]
    raw_cols = columns if columns is not None else cols
    columns = js_round(_finite(raw_cols, 80, 1, 2000))
    cell_aspect = _finite(cell_aspect, 2, 0.25, 8)
    rows = js_round(_finite(rows, max(1, js_round((columns * (height / width)) / cell_aspect)), 1, 2000))
    light, color = background == 'light', bool(color)
    explicit_pal = resolve_headless_dither_palette(palette)
    pw, ph = columns * sx, rows * sy
    n = pw * ph
    glyph_map = HALF_MAP if mode == 'half' else QUAD if mode == 'quad' else SEXTANT if mode == 'sextant' else OCTANT_MAP if mode == 'octant' else BRAILLE_MAP

    red, green, blue, count = _f32(n), _f32(n), _f32(n), _f32(n)
    cover = _f32(n) if channels == 4 else None
    ground = 1 if light else 0
    lin = _LINEAR
    inv255 = 1 / 255
    px_of = [min(pw - 1, (x * pw) // width) for x in range(width)]

    if channels == 4:
        for y in range(height):
            py = min(ph - 1, (y * ph) // height)
            p_row = py * pw
            i = y * width * 4
            for x in range(width):
                p = p_row + px_of[x]
                r, g, b = lin[data[i]], lin[data[i + 1]], lin[data[i + 2]]
                a8 = data[i + 3]
                if a8 == 255:
                    cover[p] += 1
                else:
                    a = a8 * inv255
                    g0 = ground * (1 - a)
                    r = r * a + g0
                    g = g * a + g0
                    b = b * a + g0
                    cover[p] += a
                red[p] += r
                green[p] += g
                blue[p] += b
                count[p] += 1
                i += 4
    elif channels == 3:
        for y in range(height):
            py = min(ph - 1, (y * ph) // height)
            p_row = py * pw
            i = y * width * 3
            for x in range(width):
                p = p_row + px_of[x]
                red[p] += lin[data[i]]
                green[p] += lin[data[i + 1]]
                blue[p] += lin[data[i + 2]]
                count[p] += 1
                i += 3
    else:
        for y in range(height):
            py = min(ph - 1, (y * ph) // height)
            p_row = py * pw
            row_off = y * width
            for x in range(width):
                p = p_row + px_of[x]
                v = lin[data[row_off + x]]
                red[p] += v
                green[p] += v
                blue[p] += v
                count[p] += 1

    if width < pw or height < ph:
        for py in range(ph):
            p_row = py * pw
            y = min(height - 1, math.floor(((py + 0.5) * height) / ph))
            for px in range(pw):
                p = p_row + px
                if count[p]:
                    continue
                x = min(width - 1, math.floor(((px + 0.5) * width) / pw))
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
                    cover[p] = a
                red[p], green[p], blue[p], count[p] = r, g, b, 1

    lines = []
    fg = bytearray(columns * rows * 3) if color else None
    bg = bytearray(columns * rows * 3) if color and mode != 'braille' else None

    if color and mode != 'braille':
        for p in range(n):
            k = count[p] if count[p] > 1 else 1
            red[p] /= k
            green[p] /= k
            blue[p] /= k
        # Honor explicit `dither` and/or `palette` when `color=True` by pre-dithering/quantizing sub-pixels in OKLab,
        # preserving transparent pixel alpha (0) so transparent regions never bleed error into opaque edges.
        explicit_color_dither = (
            'floyd-steinberg' if (dither is True or dither == 'diffuse')
            else 'bayer8' if dither == 'ordered'
            else dither.strip().lower() if _is_studio_dither(dither)
            else None
        )
        if explicit_color_dither is not None or explicit_pal is not None:
            rgba = bytearray(n * 4)
            for p in range(n):
                cov_a = (cover[p] / count[p]) if (cover is not None and count[p] > 0) else 1.0
                if cov_a < 0.5:
                    rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = rgba[p * 4 + 3] = 0
                else:
                    sr = max(0.0, min(1.0, (red[p] - ground * (1.0 - cov_a)) / cov_a)) if cov_a < 1.0 else red[p]
                    sg = max(0.0, min(1.0, (green[p] - ground * (1.0 - cov_a)) / cov_a)) if cov_a < 1.0 else green[p]
                    sb = max(0.0, min(1.0, (blue[p] - ground * (1.0 - cov_a)) / cov_a)) if cov_a < 1.0 else blue[p]
                    rgba[p * 4] = to_srgb(sr)
                    rgba[p * 4 + 1] = to_srgb(sg)
                    rgba[p * 4 + 2] = to_srgb(sb)
                    rgba[p * 4 + 3] = max(1, js_round(cov_a * 255))
            dither_pixels(
                rgba, pw, ph,
                algorithm=explicit_color_dither if explicit_color_dither is not None else 'bayer8',
                palette=explicit_pal[0] if explicit_pal is not None else 'original',
                colors=explicit_pal[1] if explicit_pal is not None else (),
                color_space='oklab',
                linear=True,
                serpentine=True,
                amount=1.0 if explicit_color_dither is not None else 0.0,
                threshold=0.5 if threshold is None else threshold,
            )
            for p in range(n):
                cov_a = (cover[p] / count[p]) if (cover is not None and count[p] > 0) else 1.0
                if cov_a < 0.5:
                    continue
                dr = lin[rgba[p * 4]]
                dg = lin[rgba[p * 4 + 1]]
                db = lin[rgba[p * 4 + 2]]
                if cov_a < 1.0:
                    red[p] = dr * cov_a + ground * (1.0 - cov_a)
                    green[p] = dg * cov_a + ground * (1.0 - cov_a)
                    blue[p] = db * cov_a + ground * (1.0 - cov_a)
                else:
                    red[p] = dr
                    green[p] = dg
                    blue[p] = db
        m_sub = sx * sy
        inv_m = 1 / m_sub
        full_bits = (1 << m_sub) - 1
        half_masks = (1 << (m_sub - 1)) - 1
        alpha = None
        cell_lab = _f32(8 * 3)
        cell_r = _f32(8)
        cell_g = _f32(8)
        cell_b = _f32(8)
        dp_l = [0.0] * 128
        dp_a = [0.0] * 128
        dp_b = [0.0] * 128
        dp_cnt = [0] * 128

        for r in range(rows):
            line_chars = []
            r_sy = r * sy
            for c in range(columns):
                c_sx = c * sx
                if cover is not None:
                    covered = seen = 0.0
                    for y in range(sy):
                        p_base = (r_sy + y) * pw + c_sx
                        for x in range(sx):
                            p = p_base + x
                            covered += cover[p]
                            seen += count[p]
                    share = covered / seen if seen else 0.0
                    if share < 1 - 1e-6:
                        if alpha is None:
                            alpha = bytearray(b'\xff' * (columns * rows))
                        at, cell = (r * columns + c) * 3, r * columns + c
                        bits = on = 0
                        sr = sg = sb = 0.0
                        for y in range(sy):
                            p_base = (r_sy + y) * pw + c_sx
                            for x in range(sx):
                                p = p_base + x
                                a = cover[p] / count[p] if count[p] else 0.0
                                if a < 0.5:
                                    continue
                                bits |= 1 << (y * sx + x)
                                on += 1
                                sr += (red[p] - ground * (1 - a)) / a
                                sg += (green[p] - ground * (1 - a)) / a
                                sb += (blue[p] - ground * (1 - a)) / a
                        if not on:
                            alpha[cell] = 0
                            fill = 255 if light else 0
                            fg[at:at + 3] = bg[at:at + 3] = bytes((fill, fill, fill))
                            line_chars.append(' ')
                            continue
                        alpha[cell] = max(1, min(254, js_round(share * 255)))
                        fg[at] = bg[at] = to_srgb(sr / on)
                        fg[at + 1] = bg[at + 1] = to_srgb(sg / on)
                        fg[at + 2] = bg[at + 2] = to_srgb(sb / on)
                        line_chars.append(glyph_map[bits])
                        continue

                sum_l = sum_a = sum_b = 0.0
                tot_r = tot_g = tot_b = 0.0
                idx = 0
                for y in range(sy):
                    p_base = (r_sy + y) * pw + c_sx
                    for x in range(sx):
                        p = p_base + x
                        cr, cg, cb = red[p], green[p], blue[p]
                        cell_r[idx] = cr
                        cell_g[idx] = cg
                        cell_b[idx] = cb
                        tot_r += cr
                        tot_g += cg
                        tot_b += cb
                        o3 = idx * 3
                        _lin_rgb_to_oklab(cr, cg, cb, cell_lab, o3)
                        sum_l += cell_lab[o3]
                        sum_a += cell_lab[o3 + 1]
                        sum_b += cell_lab[o3 + 2]
                        idx += 1

                mean_l, mean_a, mean_b = sum_l * inv_m, sum_a * inv_m, sum_b * inv_m
                spread2 = 0.0
                for i in range(m_sub):
                    o3 = i * 3
                    dl = cell_lab[o3] - mean_l
                    da = cell_lab[o3 + 1] - mean_a
                    db = cell_lab[o3 + 2] - mean_b
                    spread2 += dl * dl + da * da + db * db

                at = (r * columns + c) * 3
                if spread2 < 2.5e-5:
                    fg[at] = bg[at] = to_srgb(tot_r / m_sub)
                    fg[at + 1] = bg[at + 1] = to_srgb(tot_g / m_sub)
                    fg[at + 2] = bg[at + 2] = to_srgb(tot_b / m_sub)
                    line_chars.append(glyph_map[full_bits])
                    continue

                best_mask = 1
                best_score = -1.0
                for mask in range(1, half_masks + 1):
                    prev = mask & (mask - 1)
                    bit = (mask ^ prev).bit_length() - 1
                    o3 = bit * 3
                    l1 = dp_l[prev] + cell_lab[o3]
                    a1 = dp_a[prev] + cell_lab[o3 + 1]
                    b1 = dp_b[prev] + cell_lab[o3 + 2]
                    cnt1 = dp_cnt[prev] + 1
                    dp_l[mask] = l1
                    dp_a[mask] = a1
                    dp_b[mask] = b1
                    dp_cnt[mask] = cnt1
                    cnt0 = m_sub - cnt1
                    l0 = sum_l - l1
                    a0 = sum_a - a1
                    b0 = sum_b - b1
                    score = (l1 * l1 + a1 * a1 + b1 * b1) / cnt1 + (l0 * l0 + a0 * a0 + b0 * b0) / cnt0
                    if score > best_score:
                        best_score = score
                        best_mask = mask

                c1 = dp_cnt[best_mask]
                c0 = m_sub - c1
                l1 = dp_l[best_mask]
                r1 = g1 = b1 = 0.0
                for i in range(m_sub):
                    if best_mask & (1 << i):
                        r1 += cell_r[i]
                        g1 += cell_g[i]
                        b1 += cell_b[i]
                avg_l1 = l1 / c1
                avg_l0 = (sum_l - l1) / c0
                if avg_l1 >= avg_l0:
                    bits = best_mask
                    fg_r, fg_g, fg_b = r1 / c1, g1 / c1, b1 / c1
                    bg_r, bg_g, bg_b = (tot_r - r1) / c0, (tot_g - g1) / c0, (tot_b - b1) / c0
                else:
                    bits = full_bits ^ best_mask
                    fg_r, fg_g, fg_b = (tot_r - r1) / c0, (tot_g - g1) / c0, (tot_b - b1) / c0
                    bg_r, bg_g, bg_b = r1 / c1, g1 / c1, b1 / c1
                fg[at] = to_srgb(fg_r)
                fg[at + 1] = to_srgb(fg_g)
                fg[at + 2] = to_srgb(fg_b)
                bg[at] = to_srgb(bg_r)
                bg[at + 1] = to_srgb(bg_g)
                bg[at + 2] = to_srgb(bg_b)
                line_chars.append(glyph_map[bits])
            lines.append(''.join(line_chars))
        if explicit_pal is not None:
            if fg is not None:
                _quantize_rgb_buffer_oklab(fg, columns, rows, explicit_pal)
            if bg is not None:
                _quantize_rgb_buffer_oklab(bg, columns, rows, explicit_pal)
        return AsciiGrid(columns, rows, lines, bytes(fg), 'light' if light else 'dark', cell_aspect, bytes(bg),
                         bytes(alpha) if alpha is not None else None)

    # Monochrome / braille path: tone + levels + serpentine Floyd-Steinberg or 8x8 Bayer ordered dithering.
    tone = _f32(n)
    for p in range(n):
        k = count[p] if count[p] > 1 else 1
        rr, gg, bb = red[p] / k, green[p] / k, blue[p] / k
        red[p], green[p], blue[p] = rr, gg, bb
        lum = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb
        tone[p] = lum * 12.92 if lum <= 0.0031308 else 1.055 * js_pow(lum, 1 / 2.4) - 0.055
    lo, hi = (0, 1) if levels == 'none' else levels_of(tone)
    span = 1 / max(hi - lo, 1e-3)
    want = array('f', [1 - t if light else t for t in (0 if (v - lo) * span < 0 else 1 if (v - lo) * span > 1 else (v - lo) * span for v in tone)])
    threshold = 0.5 if threshold is None else threshold
    raw_dither = 'diffuse' if dither is True else False if dither == 'none' else ('diffuse' if dither is None else dither)
    oklab_algo = raw_dither.strip().lower() if _is_studio_dither(raw_dither) else None
    lit = bytearray(n)
    if oklab_algo is not None:
        rgba = bytearray(n * 4)
        for p in range(n):
            cov_a = (cover[p] / count[p]) if (cover is not None and count[p] > 0) else 1.0
            if cov_a < 0.5:
                rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = rgba[p * 4 + 3] = 0
            else:
                v = max(0, min(255, js_round(want[p] * 255)))
                rgba[p * 4] = v
                rgba[p * 4 + 1] = v
                rgba[p * 4 + 2] = v
                rgba[p * 4 + 3] = max(1, js_round(cov_a * 255))
        dither_pixels(
            rgba, pw, ph,
            algorithm=oklab_algo,
            palette=('#000000', '#ffffff'),
            color_space='oklab',
            linear=True,
            serpentine=True,
            amount=1.0,
            threshold=threshold,
        )
        for p in range(n):
            lit[p] = 1 if (rgba[p * 4 + 3] > 0 and rgba[p * 4] >= 128) else 0
        if color:
            c_rgba = bytearray(n * 4)
            for p in range(n):
                cov_a = (cover[p] / count[p]) if (cover is not None and count[p] > 0) else 1.0
                if cov_a < 0.5:
                    c_rgba[p * 4] = c_rgba[p * 4 + 1] = c_rgba[p * 4 + 2] = c_rgba[p * 4 + 3] = 0
                else:
                    c_rgba[p * 4] = to_srgb(red[p])
                    c_rgba[p * 4 + 1] = to_srgb(green[p])
                    c_rgba[p * 4 + 2] = to_srgb(blue[p])
                    c_rgba[p * 4 + 3] = max(1, js_round(cov_a * 255))
            dither_pixels(
                c_rgba, pw, ph,
                algorithm=oklab_algo,
                palette=explicit_pal[0] if explicit_pal is not None else 'original',
                colors=explicit_pal[1] if explicit_pal is not None else (),
                color_space='oklab',
                linear=True,
                serpentine=True,
                amount=1.0,
                threshold=threshold,
            )
            for p in range(n):
                if c_rgba[p * 4 + 3] == 0:
                    continue
                red[p] = lin[c_rgba[p * 4]]
                green[p] = lin[c_rgba[p * 4 + 1]]
                blue[p] = lin[c_rgba[p * 4 + 2]]
    elif raw_dither == 'diffuse':
        for y in range(ph):
            rev = (y & 1) == 1
            direction = -1 if rev else 1
            has_next_row = y + 1 < ph
            y_off = y * pw
            for step in range(pw):
                x = (pw - 1 - step) if rev else step
                p = y_off + x
                v = want[p]
                on = 1 if v > threshold else 0
                lit[p] = on
                error = v - on
                nx = x + direction
                if 0 <= nx < pw:
                    want[p + direction] += error * 0.4375
                if has_next_row:
                    px = x - direction
                    if 0 <= px < pw:
                        want[p + pw - direction] += error * 0.1875
                    want[p + pw] += error * 0.3125
                    if 0 <= nx < pw:
                        want[p + pw + direction] += error * 0.0625
    elif raw_dither == 'ordered':
        bayer8 = _BAYER8
        for y in range(ph):
            b_row = (y & 7) * 8
            y_off = y * pw
            for x in range(pw):
                p = y_off + x
                lit[p] = 1 if want[p] > bayer8[b_row + (x & 7)] else 0
    else:
        for p in range(n):
            lit[p] = 1 if want[p] > threshold else 0

    for r in range(rows):
        line_chars = []
        r_sy = r * sy
        for c in range(columns):
            bits = on = 0
            sr = sg = sb = 0.0
            c_sx = c * sx
            for y in range(sy):
                p_base = (r_sy + y) * pw + c_sx
                b_row = y * sx
                for x in range(sx):
                    p = p_base + x
                    if lit[p]:
                        bits |= 1 << (b_row + x)
                        if fg is not None:
                            on += 1
                            sr += red[p]
                            sg += green[p]
                            sb += blue[p]
            if fg is not None:
                at = (r * columns + c) * 3
                if on:
                    inv = 1 / on
                    fg[at] = to_srgb(sr * inv)
                    fg[at + 1] = to_srgb(sg * inv)
                    fg[at + 2] = to_srgb(sb * inv)
                else:
                    fg[at] = fg[at + 1] = fg[at + 2] = 0
            line_chars.append(glyph_map[bits])
        lines.append(''.join(line_chars))
    if fg is not None and explicit_pal is not None:
        _quantize_rgb_buffer_oklab(fg, columns, rows, explicit_pal)
    return AsciiGrid(columns, rows, lines, bytes(fg) if fg is not None else None, 'light' if light else 'dark', cell_aspect)


__all__ = ('BRAILLE_MAP', 'LAYOUT', 'OCTANT_MAP', 'SEXTANT', 'glyph_of', 'to_block_grid')
