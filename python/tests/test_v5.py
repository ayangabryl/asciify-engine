"""Comprehensive v5.4.0 tests: 31 charsets, Unicode 16.0 octants, 19-engine OKLab dither parity,
to_unicode_shape_grid parity, AsciiCanvas + AsciiTimeline, and v5 CLI options."""
import base64
import json
import subprocess
import sys
import zlib

import pytest
from conftest import fixture, snake

from asciify_engine import (
    CHARACTER_SETS,
    DITHER_ALGORITHMS,
    OCTANT_MAP,
    PALETTES,
    SHADER_PALETTES,
    STUDIO_PALETTES,
    UNICODE_SHAPE_PRESETS,
    AsciiGrid,
    __version__,
    canvas_from_grid,
    canvas_from_text,
    create_ascii_canvas,
    create_ascii_timeline,
    deserialize_ascii_canvas,
    diff_ascii_grids,
    dither_pixels,
    get_unicode_shape_preset,
    grid_to_ansi,
    grid_to_svg,
    grid_to_text,
    nearest_ansi256,
    resolve_charset,
    resolve_palette,
    resolve_shader_palette,
    single_color_to_five_stops,
    to_ascii_grid,
    to_block_grid,
    to_unicode_shape_grid,
)

V5_DATA = fixture('v5_parity.json')
DITHER_INPUT = {
    'width': V5_DATA['ditherInput']['width'],
    'height': V5_DATA['ditherInput']['height'],
    'channels': V5_DATA['ditherInput']['channels'],
    'data': zlib.decompress(base64.b64decode(V5_DATA['ditherInput']['data'])),
}


def _unpack(b64_str):
    return zlib.decompress(base64.b64decode(b64_str))


def _b64(value):
    return None if value is None else base64.b64encode(value).decode()


def _make_gradient(w=64, h=32):
    data = bytearray(w * h * 4)
    for y in range(h):
        for x in range(w):
            i = (y * w + x) * 4
            data[i] = int((x / max(1, w - 1)) * 255)
            data[i + 1] = int((y / max(1, h - 1)) * 255)
            data[i + 2] = int(((x + y) / max(1, w + h - 2)) * 255)
            data[i + 3] = 255
    return {'data': bytes(data), 'width': w, 'height': h, 'channels': 4}


def test_version():
    assert __version__ == '5.7.0'


# ── 1. Character sets (31 canonical sets + resolve_charset) ──

def test_character_sets_31():
    assert len(CHARACTER_SETS) == 31
    assert CHARACTER_SETS['dots'] == ' ·∙•○◎◉●'
    assert CHARACTER_SETS['dotsSolid'] == ' ·∙•●'
    assert CHARACTER_SETS['box'] == ' ─│┌┐└┘├┤┬┴┼═║╔╗╚╝╬'
    assert CHARACTER_SETS['photo'] == ' _.,:;*!/<[j7Jy23A#0DRNB'
    assert CHARACTER_SETS['kanji'] == ' 一二人小大中日本目田長間語書曜驚霧'
    assert CHARACTER_SETS['katakana'] == ' ･ｰﾆﾉﾝｲｼﾘｱﾜﾂﾊｻﾈﾙﾎ'
    assert CHARACTER_SETS['braille'] == ' ⠁⠃⠇⡇⣇⣧⣷⣿'
    for name, chars in CHARACTER_SETS.items():
        assert chars.startswith(' '), f'{name} should start with space'
        assert resolve_charset(name) == chars
        assert resolve_charset(name.upper()) == chars


def test_resolve_charset_aliases_and_custom():
    assert resolve_charset(None) is None
    assert resolve_charset('') is None
    assert resolve_charset('dots-solid') == CHARACTER_SETS['dotsSolid']
    assert resolve_charset('dots_solid') == CHARACTER_SETS['dotsSolid']
    assert resolve_charset(' .oO@') == ' .oO@'
    assert resolve_charset('abc') == ' abc'


def test_cols_alias_and_kanji_square_aspect():
    grad = _make_gradient(64, 32)
    g1 = to_ascii_grid(grad, columns=24)
    g2 = to_ascii_grid(grad, cols=24)
    assert g1 == g2

    kanji = to_ascii_grid(grad, cols=16, charset='kanji', mode='shape')
    assert kanji.cell_aspect == 1
    assert any('\u4e00' <= ch <= '\u9fff' for ch in ''.join(kanji.lines))
    assert not any(ch.isascii() and ch.isalnum() for ch in ''.join(kanji.lines))

    b1 = to_block_grid(grad, columns=16, mode='octant', color=True)
    b2 = to_block_grid(grad, cols=16, mode='octant', color=True)
    assert b1 == b2


# ── 2. Unicode 16.0 Octants & SVG vectorization ──

def test_octant_map_and_svg_vectorization():
    assert len(OCTANT_MAP) == 256
    assert OCTANT_MAP[0x00] == ' '
    assert OCTANT_MAP[0xFF] == '█'
    assert OCTANT_MAP[0x0F] == '▀'
    assert OCTANT_MAP[0xF0] == '▄'
    # Top-left + bottom-right lit => bitmask 0x81 in U+1CD00..U+1CDE5
    cp = ord(OCTANT_MAP[0x81])
    assert 0x1CD00 <= cp <= 0x1CDE5

    data = bytearray(2 * 4 * 4)
    for i in range(0, len(data), 4):
        data[i + 3] = 255
    data[0:4] = b'\xff\xff\xff\xff'  # (0, 0)
    data[(3 * 2 + 1) * 4:(3 * 2 + 1) * 4 + 4] = b'\xff\xff\xff\xff'  # (1, 3)

    mono = to_block_grid({'data': bytes(data), 'width': 2, 'height': 4}, cols=1, rows=1, mode='octant', color=False, levels='none')
    assert mono.lines == [OCTANT_MAP[0x81]]
    svg = grid_to_svg(mono)
    assert '<path ' in svg
    assert '<text ' not in svg
    assert 'Noto Sans CJK JP' in svg

    color_oct = to_block_grid(_make_gradient(32, 32), cols=8, rows=4, mode='octant', color=True)
    assert color_oct.backgrounds is not None
    assert color_oct.colors is not None
    assert '<path ' in grid_to_svg(color_oct)
    assert '\x1b[38;5;' in grid_to_ansi(color_oct, color='256')
    # Pure gray should pick xterm-256 grayscale ramp (232..255) via OKLab matching
    assert 232 <= nearest_ansi256(128, 128, 128) <= 255


# ── 3. OKLab dither_pixels exact parity against TS engine ──

@pytest.mark.parametrize('case', V5_DATA['ditherCases'], ids=[c['name'] for c in V5_DATA['ditherCases']])
def test_dither_pixels_parity(case):
    buf = bytearray(DITHER_INPUT['data'])
    out = dither_pixels(buf, DITHER_INPUT['width'], DITHER_INPUT['height'], options=case['options'], time=case['time'])
    assert out is buf
    assert bytes(buf) == _unpack(case['expected'])


def test_dither_algorithms_palettes_and_grid_integration():
    assert len(DITHER_ALGORITHMS) == 20
    assert len([a for a in DITHER_ALGORITHMS if a != 'none']) == 19
    assert len(PALETTES) == 21
    assert 'dracula' in PALETTES and 'obsidian' in PALETTES and 'catppuccin' in PALETTES
    assert 'pico8' in STUDIO_PALETTES and 'gameboy' in STUDIO_PALETTES

    grad = _make_gradient(32, 16)
    # Named taxonomy palette + custom hex list
    out_named = dither_pixels(grad, algorithm='atkinson', palette='dracula', color_space='oklab')
    assert out_named['width'] == 32 and out_named['height'] == 16 and len(out_named['data']) == 32 * 16 * 4

    custom = ['#000000', '#ff0000', '#ffffff']
    out_custom = dither_pixels(grad, algorithm='blue-noise', palette=custom, color_space='oklab')
    allowed = {(0, 0, 0), (255, 0, 0), (255, 255, 255)}
    raw = out_custom['data']
    for i in range(0, len(raw), 4):
        assert (raw[i], raw[i + 1], raw[i + 2]) in allowed

    # Pass OKLab dither algorithm directly into to_ascii_grid & to_block_grid
    g_ascii = to_ascii_grid(grad, cols=16, dither='bayer8', palette='dracula', color=True)
    assert g_ascii.columns == 16 and g_ascii.colors is not None
    g_block = to_block_grid(grad, cols=16, mode='octant', dither='riemersma', palette='#000,#0f0,#fff', color=True)
    assert g_block.columns == 16 and g_block.backgrounds is not None


# ── 4. to_unicode_shape_grid exact parity against TS engine ──

@pytest.mark.parametrize('case', V5_DATA['unicodeShapeCases'], ids=[c['name'] for c in V5_DATA['unicodeShapeCases']])
def test_unicode_shape_grid_parity(case, pixels):
    got = to_unicode_shape_grid(pixels[case['picture']], **snake(case['options']))
    want = case['expected']
    assert (got.columns, got.rows) == (want['columns'], want['rows'])
    assert got.lines == want['lines']
    assert _b64(got.colors) == want['colors']
    assert got.background == want['background']
    assert got.cell_aspect == want['cellAspect']


def test_unicode_shape_presets():
    assert UNICODE_SHAPE_PRESETS == ('kanji', 'katakana')
    kp = get_unicode_shape_preset('kanji')
    assert len(kp.chars) == 49 and len(kp.coverage) == 49 * 15
    with pytest.raises(ValueError):
        get_unicode_shape_preset('unknown')


# ── 5. AsciiCanvas, diff_ascii_grids & AsciiTimeline ──

def test_canvas_drawing_junctions_and_exports():
    c = create_ascii_canvas(24, 10)
    c.draw_rect(0, 0, 24, 10, border='rounded', title='EDITOR', fg='#d4ff00')
    c.draw_line(2, 5, 21, 5, box_style='single', fg='#ffffff')
    c.draw_line(12, 2, 12, 8, box_style='single', fg='#ffffff')
    c.draw_text(3, 2, 'Hello\nWorld', fg='#80e0ff')
    c.draw_ellipse(18, 3, 2, 1, char='●', fg='#ff6a3d')

    assert c.get_cell(12, 5).ch == '┼'
    assert c.get_cell(0, 0).ch == '╭'
    assert c.get_cell(23, 9).ch == '╯'

    text = c.to_text()
    assert 'EDITOR' in text
    assert 'Hello' in text
    assert '\x1b[38;2;' in c.to_ansi()
    svg = c.to_svg()
    assert '<svg' in svg and '<path ' in svg  # box-drawing strokes vectorized
    assert '<pre' in c.to_html()


def test_canvas_layers_lock_opacity_offsets_and_merge():
    c = create_ascii_canvas(10, 4)
    c.draw_rect(0, 0, 10, 4, border='none', fill='.', fg='#404040')
    top = c.add_layer(name='Badge', offset_x=2, offset_y=1, opacity=0.5, blend_mode='normal')
    c.draw_text(0, 0, 'HI', fg='#ffffff')

    assert c.get_composite_cell(2, 1).ch == 'H'
    assert c.get_composite_cell(3, 1).ch == 'I'
    assert c.get_composite_cell(0, 0).ch == '.'

    # Locked layer ignores writes
    c.update_layer(top.id, locked=True)
    c.set_cell(0, 0, 'Z')
    assert c.get_cell(0, 0).ch == 'H'
    c.update_layer(top.id, locked=False)

    # Visibility toggle
    c.update_layer(top.id, visible=False)
    assert c.get_composite_cell(2, 1).ch == '.'
    c.update_layer(top.id, visible=True)

    assert c.merge_down(top.id) is True
    assert len(c.list_layers()) == 1
    assert c.get_composite_cell(2, 1).ch == 'H'

    # Duplicate, move, blend modes, flatten, remove
    dup = c.duplicate_layer(name='Dup')
    assert dup is not None and len(c.list_layers()) == 2
    assert c.move_layer(dup.id, 0) is True
    c.update_layer(dup.id, blend_mode='multiply', opacity=0.8)
    assert c.remove_layer(dup.id) is True
    assert len(c.list_layers()) == 1
    flat = c.flatten()
    assert flat.name == 'Flattened'


def test_canvas_all_junctions_transforms_and_text_wrap():
    # Box-drawing junctions: ┌ ┐ └ ┘ ┬ ┴ ├ ┤ ┼
    c = create_ascii_canvas(12, 8)
    c.draw_rect(1, 1, 9, 6, border='single')
    c.draw_line(5, 1, 5, 6, box_style='single')
    c.draw_line(1, 3, 9, 3, box_style='single')
    assert c.get_cell(1, 1).ch == '┌'
    assert c.get_cell(9, 1).ch == '┐'
    assert c.get_cell(1, 6).ch == '└'
    assert c.get_cell(9, 6).ch == '┘'
    assert c.get_cell(5, 1).ch == '┬'
    assert c.get_cell(5, 6).ch == '┴'
    assert c.get_cell(1, 3).ch == '├'
    assert c.get_cell(9, 3).ch == '┤'
    assert c.get_cell(5, 3).ch == '┼'

    # Filled ellipse, erase, clear(rect), flip, shift, crop, clone, text wrap/align
    e = create_ascii_canvas(10, 6)
    e.draw_ellipse(5, 3, 3, 2, char='*', filled=True, fg='#ff8800')
    assert e.get_cell(5, 3).ch == '*'
    e.erase_cell(5, 3)
    assert e.get_cell(5, 3).ch == ''
    e.clear({'x': 0, 'y': 0, 'width': 4, 'height': 6})
    e.draw_text(0, 0, 'one two three', max_width=7, align='right')
    assert e.get_cell(6, 0).ch == 'o'
    e.flip_horizontal().flip_vertical().shift(1, 0, wrap=True)
    cloned = e.clone()
    assert cloned.to_text() == e.to_text()
    cloned.crop(1, 1, 4, 3)
    assert (cloned.columns, cloned.rows) == (4, 3)


def test_canvas_flood_fill_regions_transforms_undo_redo_and_serialize():
    c = create_ascii_canvas(10, 6)
    c.draw_rect(0, 0, 10, 6, border='ascii')
    assert c.flood_fill(2, 2, '#') == 32
    assert c.get_cell(5, 3).ch == '#'

    reg = c.copy_region(0, 0, 4, 3)
    c.checkpoint()
    c.clear()
    c.paste_region(reg, 2, 1)
    assert c.get_cell(2, 1).ch == '+'
    assert c.get_cell(3, 2).ch == '#'

    assert c.can_undo is True
    assert c.undo() is True
    assert c.get_cell(5, 3).ch == '#'
    assert c.can_redo is True
    assert c.redo() is True
    assert c.get_cell(2, 1).ch == '+'

    c.rotate90()
    assert (c.columns, c.rows) == (6, 10)
    c.resize(8, 8)
    assert (c.columns, c.rows) == (8, 8)

    restored = deserialize_ascii_canvas(json.dumps(c.serialize()))
    assert restored.to_text() == c.to_text()


def test_canvas_blit_diff_wide_cjk_emoji_and_timeline():
    grid = to_ascii_grid(_make_gradient(16, 8), cols=8, color=True)
    c = canvas_from_grid(grid)
    assert (c.columns, c.rows) == (grid.columns, grid.rows)

    a = canvas_from_text('AAAA\nBBBB')
    b = canvas_from_text('AAXA\nBBBB')
    diff = diff_ascii_grids(a.to_grid(), b.to_grid())
    assert diff.count == 1
    assert (diff.patches[0].x, diff.patches[0].y, diff.patches[0].ch) == (2, 0, 'X')

    # Wide CJK & ZWJ emoji alignment
    wc = create_ascii_canvas(12, 3)
    wc.draw_text(0, 0, '日本A', fg='#ffffff')
    assert wc.get_cell(0, 0).ch == '日'
    assert wc.get_cell(2, 0).ch == '本'
    assert wc.get_cell(4, 0).ch == 'A'
    assert wc.to_text().split('\n')[0].startswith('日本A')
    wc.draw_text(0, 1, '👩‍💻OK', fg='#80e0ff')
    assert wc.get_cell(0, 1).ch == '👩‍💻'
    assert wc.get_cell(2, 1).ch == 'O'
    assert '日本' in wc.to_ansi()
    assert '日本' in wc.to_svg()

    # Timeline
    tl = create_ascii_timeline(8, 3, fps=10)
    tl.current.canvas.draw_text(0, 1, 'FRAME 1')
    tl.add_frame()
    tl.current.canvas.draw_text(0, 1, 'FRAME 2')
    assert tl.length == 2
    assert len(tl.onion_skin(1)) == 1
    anim_svg = tl.to_animated_svg()
    assert '@keyframes' in anim_svg and '<svg' in anim_svg


# ── 6. CLI v5 options (--mode octant, --dither, --palette, --cols, --version) ──

def test_cli_v5_flags(tmp_path):
    Image = pytest.importorskip('PIL.Image')
    grad = _make_gradient(32, 32)
    path = tmp_path / 'grad.png'
    Image.frombytes('RGBA', (grad['width'], grad['height']), grad['data']).save(path)

    # --version
    ver = subprocess.run([sys.executable, '-m', 'asciify_engine', '--version'], capture_output=True, text=True, check=True)
    assert '5.7.0' in ver.stdout

    # --mode octant --cols 12 --color --format svg
    oct_res = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(path), '--cols', '12', '--mode', 'octant', '--color', '--format', 'svg'],
        capture_output=True, text=True, encoding='utf-8', check=True,
    )
    assert '<svg' in oct_res.stdout and '<path ' in oct_res.stdout

    # --dither atkinson --palette dracula --cols 16 --256
    dith_res = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(path), '--cols', '16', '--dither', 'atkinson', '--palette', 'dracula', '--256'],
        capture_output=True, text=True, encoding='utf-8', check=True,
    )
    assert '\x1b[38;5;' in dith_res.stdout

    # --octant shorthand + --dither none + --charset kanji
    oct_short = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(path), '--cols', '10', '--octant', '--dither', 'none'],
        capture_output=True, text=True, encoding='utf-8', check=True,
    )
    assert len(oct_short.stdout.strip().split('\n')) >= 1

    kanji_cli = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(path), '--cols', '10', '-c', 'kanji'],
        capture_output=True, text=True, encoding='utf-8', check=True,
    )
    assert any('\u4e00' <= ch <= '\u9fff' for ch in kanji_cli.stdout)


# ── 7. v5.4.1 hardening regressions (wide-char, alpha, SHADER_PALETTES, upscaling, CLI errors) ──

def test_canvas_clone_and_deserialize_preserve_wide_cjk_and_emoji():
    c = create_ascii_canvas(8, 2)
    c.draw_text(0, 0, '世界AB', fg='#80e0ff')
    c.draw_text(0, 1, '👩‍💻OK', fg='#ff6a3d')

    # Serialized cells must skip wide-char trailing continuation cells.
    ser = c.serialize()
    cell_indices = [cell['i'] for cell in ser['layers'][0]['cells']]
    assert 1 not in cell_indices and 3 not in cell_indices and 9 not in cell_indices

    cloned = c.clone()
    assert cloned.to_text() == c.to_text()
    assert cloned.to_text().split('\n')[0].startswith('世界AB')
    assert cloned.to_text().split('\n')[1].startswith('👩‍💻OK')

    restored = deserialize_ascii_canvas(json.dumps(ser))
    assert restored.to_text() == c.to_text()

    # Legacy v5.4.0 JSON containing continuation cells should also deserialize safely without erasing wide glyphs.
    legacy = {
        'version': 1,
        'columns': 8,
        'rows': 1,
        'background': 'dark',
        'cellAspect': 2.0,
        'emptyChar': ' ',
        'activeLayerId': 'layer-1',
        'layers': [{
            'id': 'layer-1',
            'name': 'Layer 1',
            'visible': True,
            'locked': False,
            'opacity': 1.0,
            'blendMode': 'normal',
            'offsetX': 0,
            'offsetY': 0,
            'cells': [
                {'i': 0, 'ch': '世'},
                {'i': 1, 'ch': ''},
                {'i': 2, 'ch': '界'},
                {'i': 3, 'ch': ''},
                {'i': 4, 'ch': 'A'},
                {'i': 5, 'ch': 'B'},
            ],
        }],
    }
    assert deserialize_ascii_canvas(legacy).to_text().startswith('世界AB')


def test_canvas_from_grid_wide_packed_kanji_never_erases():
    # Direct 4-col wide-packed Kanji AsciiGrid ('三三三三' must stay '三三三三', not '   三').
    colors = bytes([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0])
    kanji_grid = AsciiGrid(4, 1, ['三三三三'], colors, 'dark', 1.05)
    c = canvas_from_grid(kanji_grid)
    assert c.to_text() == '三三三三'
    assert c.to_grid().colors == colors
    assert c.clone().to_text() == '三三三三'
    assert c.clone().to_grid().colors == colors

    # Also verify round-trip from to_unicode_shape_grid(preset='kanji').
    bright = {'data': bytes([200, 180, 160, 255] * 64), 'width': 8, 'height': 8, 'channels': 4}
    ugrid = to_unicode_shape_grid(bright, columns=4, rows=2, preset='kanji', color=True)
    uc = canvas_from_grid(ugrid)
    assert uc.to_grid().lines == ugrid.lines
    assert uc.clone().to_grid().lines == ugrid.lines


def test_canvas_alpha_preservation_transforms_and_wide_cleanup():
    # Transparent RGBA -> to_block_grid(color=True) -> canvas_from_grid() preserves alpha & does not backfill default_ground.
    w, h = 4, 4
    rgba = bytearray(w * h * 4)
    for y in range(h):
        for x in range(w):
            i = (y * w + x) * 4
            if x < 2:
                rgba[i:i + 4] = bytes((255, 80, 40, 255))
            else:
                rgba[i:i + 4] = bytes((0, 0, 0, 0))
    bgrid = to_block_grid({'data': bytes(rgba), 'width': w, 'height': h, 'channels': 4}, cols=4, rows=2, mode='half', color=True)
    assert bgrid.alpha is not None
    c = canvas_from_grid(bgrid)
    out = c.to_grid()
    assert out.alpha is not None
    assert list(out.alpha) == list(bgrid.alpha)
    assert out.alpha[0] == 255 and out.alpha[2] == 0
    assert c.clone().to_grid().alpha == out.alpha

    # Partial bg on a canvas must not backfill transparent cells with opaque default_ground.
    bgc = create_ascii_canvas(4, 1)
    bgc.set_cell(0, 0, 'X', fg='#ffffff', bg='#ff0000')
    bg_grid = bgc.to_grid()
    assert bg_grid.backgrounds is not None
    assert bg_grid.alpha is not None
    assert bg_grid.alpha[0] == 255
    assert bg_grid.alpha[1] == 0
    assert tuple(bg_grid.backgrounds[3:6]) == (0, 0, 0)  # never backfilled to (12, 12, 12)

    # Preserve per-cell alpha across copy/paste, flip_horizontal, flip_vertical, shift, crop, rotate90, resize.
    ac = create_ascii_canvas(4, 2)
    ac.set_cell(0, 0, 'A', fg='#ff0000', alpha=0.5)
    ac.set_cell(3, 1, 'B', fg='#00ff00', alpha=0.25)
    assert ac.to_grid().alpha is not None
    assert ac.to_grid().alpha[0] == 128
    assert ac.to_grid().alpha[7] == 64

    reg = ac.copy_region(0, 0, 2, 1)
    assert reg.cells[0].alpha == 128
    ac2 = create_ascii_canvas(4, 2)
    ac2.paste_region(reg, 1, 0)
    assert ac2.get_cell(1, 0).alpha == 128

    fh = ac.clone().flip_horizontal()
    assert fh.get_cell(3, 0).ch == 'A' and fh.get_cell(3, 0).alpha == 128
    assert fh.get_cell(0, 1).ch == 'B' and fh.get_cell(0, 1).alpha == 64

    fv = ac.clone().flip_vertical()
    assert fv.get_cell(0, 1).ch == 'A' and fv.get_cell(0, 1).alpha == 128
    assert fv.get_cell(3, 0).ch == 'B' and fv.get_cell(3, 0).alpha == 64

    # Wide-char partner cleanup in erase_cell & clear(rect), plus wideCont sanitization in rotate90/shift/resize/crop.
    wc = create_ascii_canvas(6, 2)
    wc.draw_text(0, 0, '世界AB')
    wc.erase_cell(1, 0)  # erase continuation cell of '世' -> must also clear '世' at (0, 0)
    assert wc.get_cell(0, 0).ch == ''
    assert wc.to_text().split('\n')[0] == '  界AB'

    wc2 = create_ascii_canvas(6, 1)
    wc2.draw_text(0, 0, '世界AB')
    wc2.erase_cell(0, 0)  # erase leading cell of '世' -> must also clear continuation at (1, 0)
    assert wc2.to_text() == '  界AB'

    wc3 = create_ascii_canvas(6, 1)
    wc3.draw_text(0, 0, '世界AB')
    wc3.clear({'x': 1, 'y': 0, 'width': 2, 'height': 1})  # cuts across '世' cont and '界' lead
    assert wc3.to_text() == '    AB'

    for transform in (
        lambda x: x.rotate90(),
        lambda x: x.shift(-1, 0),
        lambda x: x.shift(1, 0, wrap=True),
        lambda x: x.crop(1, 0, 4, 1),
        lambda x: x.resize(3, 1),
    ):
        t = create_ascii_canvas(6, 2)
        t.draw_text(0, 0, '世界AB')
        transform(t)
        layer = t._layers[0]
        for y in range(t.rows):
            for x in range(t.columns):
                idx = y * t.columns + x
                if layer.flags[idx] & 4:
                    assert x > 0 and layer.chars[idx - 1] != ''


def test_diff_ascii_grids_wide_alignment_and_alpha():
    a = create_ascii_canvas(8, 1).draw_text(0, 0, '世界AB').to_grid()
    b = create_ascii_canvas(8, 1).draw_text(0, 0, '世界AX').to_grid()
    diff = diff_ascii_grids(a, b)
    assert diff.count == 1
    assert (diff.patches[0].x, diff.patches[0].y, diff.patches[0].ch) == (5, 0, 'X')

    # Wide-packed Kanji grids align 1-to-1 per column.
    ka = AsciiGrid(4, 1, ['三三三三'], None, 'dark', 1.05)
    kb = AsciiGrid(4, 1, ['三二三三'], None, 'dark', 1.05)
    kdiff = diff_ascii_grids(ka, kb)
    assert kdiff.count == 1
    assert (kdiff.patches[0].x, kdiff.patches[0].y, kdiff.patches[0].ch) == (1, 0, '二')

    # Alpha change detection & skipping bogus fg diffs when both cells have alpha == 0.
    g1 = AsciiGrid(2, 1, [' A'], bytes([10, 20, 30, 255, 255, 255]), 'dark', 2.0, None, bytes([0, 255]))
    g2 = AsciiGrid(2, 1, [' A'], bytes([99, 88, 77, 255, 255, 255]), 'dark', 2.0, None, bytes([0, 255]))
    assert diff_ascii_grids(g1, g2).count == 0

    g3 = AsciiGrid(2, 1, [' A'], bytes([10, 20, 30, 255, 255, 255]), 'dark', 2.0, None, bytes([0, 128]))
    adiff = diff_ascii_grids(g1, g3)
    assert adiff.count == 1
    assert adiff.patches[0].x == 1 and adiff.patches[0].alpha == 128


def test_shader_palettes_precedence_and_single_hex_expansion():
    expected_shader_keys = {
        'thermal-violet', 'thermal-lime', 'thermal-prism',
        'wrapped-hyper', 'wrapped-sunset', 'wrapped-cyan', 'wrapped-aura', 'wrapped-acid', 'wrapped-solar',
        'aurora', 'ember', 'cobalt', 'sky-cobalt', 'cyanotype', 'riso-vermilion', 'phosphor', 'editorial-ink',
        'wcag-cobalt', 'wcag-amber', 'wcag-teal', 'wcag-paper',
    }
    assert set(SHADER_PALETTES.keys()) == expected_shader_keys
    assert len(SHADER_PALETTES) == 21
    for name in ('sky-cobalt', 'thermal-violet', 'wcag-cobalt'):
        assert resolve_palette(name) == SHADER_PALETTES[name]
        assert resolve_shader_palette(name) == SHADER_PALETTES[name]

    # Precedence: PALETTES -> SHADER_PALETTES -> STUDIO_PALETTES
    assert resolve_palette('dracula') == PALETTES['dracula']
    assert resolve_palette('sky-cobalt') == SHADER_PALETTES['sky-cobalt']
    assert resolve_palette('pico8') == STUDIO_PALETTES['pico8']
    assert resolve_shader_palette('pico8') is not None and len(resolve_shader_palette('pico8')) == 5
    assert resolve_shader_palette('#ff6a3d') is None

    # Single #hex string expands into a 5-stop darkroom ramp instead of a 1-color flood.
    stops = single_color_to_five_stops('#ff6a3d')
    assert stops is not None and len(stops) == 5
    assert stops[3] == '#ff6a3d'
    assert len(set(stops)) == 5
    assert resolve_palette('#ff6a3d') == stops
    assert resolve_palette('#f63') == single_color_to_five_stops('#f63')
    assert resolve_palette(['#ff6a3d']) == stops

    grad = _make_gradient(24, 12)
    out = dither_pixels(grad, algorithm='atkinson', palette='#ff6a3d', color_space='oklab')
    unique_rgb = {(out['data'][i], out['data'][i + 1], out['data'][i + 2]) for i in range(0, len(out['data']), 4)}
    assert len(unique_rgb) >= 3  # never floods solid with 1 color

    out_shader = dither_pixels(grad, algorithm='bayer8', palette='sky-cobalt', color_space='oklab')
    assert len(out_shader['data']) == 24 * 12 * 4


def test_unicode_shapes_upscaling_no_black_cells_and_alpha():
    # 2x2 bright image upscaled to 8x4 must have 0 pure-black cells.
    bright_2x2 = {'data': bytes([255, 200, 100, 255] * 4), 'width': 2, 'height': 2, 'channels': 4}
    grid = to_unicode_shape_grid(bright_2x2, columns=8, rows=4, preset='kanji', color=True)
    assert grid.colors is not None
    black_cells = sum(
        1 for i in range(0, len(grid.colors), 3)
        if (grid.colors[i], grid.colors[i + 1], grid.colors[i + 2]) == (0, 0, 0)
    )
    assert black_cells == 0

    # 2x2 fully transparent white pixels on dark background should blend to dark ground (all spaces), not solid ink.
    clear_2x2 = {'data': bytes([255, 255, 255, 0] * 4), 'width': 2, 'height': 2, 'channels': 4}
    clear_grid = to_unicode_shape_grid(clear_2x2, columns=8, rows=4, preset='kanji', background='dark', color=True)
    assert ''.join(clear_grid.lines).strip() == ''
    assert clear_grid.colors == bytes([0] * (8 * 4 * 3))

    # brightness, gamma, dither='ordered', previous, and palette quantization on to_ascii_grid(charset='kanji') & to_block_grid.
    grad = _make_gradient(32, 16)
    k_base = to_ascii_grid(grad, cols=10, rows=5, mode='shape', charset='kanji', levels='none')
    k_bright = to_ascii_grid(grad, cols=10, rows=5, mode='shape', charset='kanji', levels='none', brightness=0.45)
    k_gamma = to_ascii_grid(grad, cols=10, rows=5, mode='shape', charset='kanji', levels='none', gamma=2.5)
    assert k_bright.lines != k_base.lines
    assert k_gamma.lines != k_base.lines

    k_ord = to_ascii_grid(grad, cols=10, rows=5, mode='shape', charset='kanji', dither='ordered')
    k_prev = to_ascii_grid(grad, cols=10, rows=5, mode='shape', charset='kanji', dither='ordered', previous=k_ord)
    assert k_prev.lines == k_ord.lines

    # Palette strict OKLab quantization on to_ascii_grid, kanji shape delegation, and to_block_grid.
    pal = ['#102030', '#f0e0d0']
    allowed = {(0x10, 0x20, 0x30), (0xF0, 0xE0, 0xD0)}
    for g in (
        to_ascii_grid(grad, cols=12, rows=6, color=True, dither='atkinson', palette=pal),
        to_ascii_grid(grad, cols=10, rows=5, mode='shape', charset='kanji', color=True, dither='atkinson', palette=pal),
        to_block_grid(grad, cols=12, rows=6, mode='half', color=True, dither='atkinson', palette=pal),
    ):
        assert g.colors is not None
        for i in range(0, len(g.colors), 3):
            assert (g.colors[i], g.colors[i + 1], g.colors[i + 2]) in allowed

    # Transparent half-block grid with OKLab dither preserves alpha = 0 without error bleed.
    half_clear = bytearray(20 * 10 * 4)
    for y in range(10):
        for x in range(10):
            half_clear[(y * 20 + x) * 4:(y * 20 + x) * 4 + 4] = bytes((200, 120, 40, 255))
    b_trans = to_block_grid({'data': bytes(half_clear), 'width': 20, 'height': 10, 'channels': 4},
                            cols=4, rows=2, mode='half', color=True, dither='floyd-steinberg')
    assert list(b_trans.alpha) == [255, 255, 0, 0, 255, 255, 0, 0]


def test_cli_error_handling_and_palette_without_dither(tmp_path):
    Image = pytest.importorskip('PIL.Image')

    # Missing image file -> clean stderr + exit code 1 (no traceback).
    missing = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(tmp_path / 'does_not_exist.png')],
        capture_output=True, text=True, encoding='utf-8',
    )
    assert missing.returncode == 1
    assert 'Traceback' not in missing.stderr
    assert missing.stderr.strip() != ''

    # Corrupt / non-image file -> clean stderr + exit code 1 (no traceback).
    bad_file = tmp_path / 'not_an_image.png'
    bad_file.write_text('not a valid image payload', encoding='utf-8')
    corrupt = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(bad_file)],
        capture_output=True, text=True, encoding='utf-8',
    )
    assert corrupt.returncode == 1
    assert 'Traceback' not in corrupt.stderr
    assert corrupt.stderr.strip() != ''

    # Missing --fix file -> clean stderr + exit code 1.
    bad_fix = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', '--fix', str(tmp_path / 'missing.txt')],
        capture_output=True, text=True, encoding='utf-8',
    )
    assert bad_fix.returncode == 1
    assert 'Traceback' not in bad_fix.stderr

    # Valid image with --palette sky-cobalt --color and NO --dither flag works cleanly.
    grad = _make_gradient(24, 24)
    img_path = tmp_path / 'grad.png'
    Image.frombytes('RGBA', (grad['width'], grad['height']), grad['data']).save(img_path)
    pal_only = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(img_path), '--cols', '12', '--palette', 'sky-cobalt', '--color'],
        capture_output=True, text=True, encoding='utf-8', check=True,
    )
    assert '\x1b[38;2;' in pal_only.stdout

    # Invalid hex palette -> clean stderr + exit code 1 (no traceback).
    bad_pal = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(img_path), '--cols', '8', '--palette', '#zzzzzz', '--color'],
        capture_output=True, text=True, encoding='utf-8',
    )
    assert bad_pal.returncode == 1
    assert 'Traceback' not in bad_pal.stderr
