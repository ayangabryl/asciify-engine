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
    STUDIO_PALETTES,
    UNICODE_SHAPE_PRESETS,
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
    assert __version__ == '5.4.0'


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
    assert '5.4.0' in ver.stdout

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
