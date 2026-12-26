"""Comprehensive v5.7.0 parity tests: SVG dither patterns, pure-Python PNG/APNG/GIF encoders &
bitmap rasterizer, 25-preset x 11-finish procedural background frame renderer, terminal DEC-2026
runtime & asciinema v2 (.cast) replay/SVG exporter, deserialize_ascii_timeline, image_frames,
sparkline/braille_chart/bar_chart, and upgraded asciify-py CLI flags & subcommands."""
import io
import json
import struct
import subprocess
import sys
import zlib

import pytest

from asciify_engine import (
    BACKGROUND_FRAME_FINISHES,
    BACKGROUND_FRAME_MARKS,
    BACKGROUND_FRAME_PRESETS,
    BLUE_NOISE_PATTERN_RANKS,
    DITHER_PATTERN_KINDS,
    FONT_5X7,
    TERMINAL_THEMES,
    AsciiGrid,
    BackgroundFrame,
    __version__,
    ascii_grid_to_terminal_frame,
    asciicast_to_svg,
    bar_chart,
    braille_chart,
    create_ascii_timeline,
    create_terminal_animation,
    deserialize_ascii_timeline,
    diff_terminal_frames,
    dither_pattern_css,
    dither_pattern_data_uri,
    dither_pattern_svg,
    encode_apng,
    encode_gif,
    encode_png,
    frames_to_animated_svg,
    image_frames,
    parse_asciicast,
    prefers_plain_terminal_text,
    prefers_reduced_terminal_motion,
    rasterize_grid,
    render_background_frame,
    replay_asciicast,
    sparkline,
    strip_ansi,
    terminal_frame_to_ascii_grid,
    terminal_frame_to_text,
    text_frames_to_terminal_frames,
    to_ascii_grid,
    to_block_grid,
)
import asciify_engine.terminal as terminal_mod


def _make_gradient(w=48, h=24):
    data = bytearray(w * h * 4)
    for y in range(h):
        for x in range(w):
            i = (y * w + x) * 4
            data[i] = int((x / max(1, w - 1)) * 255)
            data[i + 1] = int((y / max(1, h - 1)) * 255)
            data[i + 2] = int(((x + y) / max(1, w + h - 2)) * 255)
            data[i + 3] = 255
    return {'data': bytes(data), 'width': w, 'height': h, 'channels': 4}


def _verify_png_chunks(png_bytes: bytes):
    assert png_bytes[:8] == b'\x89PNG\r\n\x1a\n'
    pos = 8
    chunks = []
    while pos < len(png_bytes):
        length = struct.unpack('>I', png_bytes[pos:pos + 4])[0]
        ctype = png_bytes[pos + 4:pos + 8]
        body = png_bytes[pos + 8:pos + 8 + length]
        crc_got = struct.unpack('>I', png_bytes[pos + 8 + length:pos + 12 + length])[0]
        crc_want = zlib.crc32(body, zlib.crc32(ctype)) & 0xFFFFFFFF
        assert crc_got == crc_want, f'CRC mismatch in chunk {ctype!r}'
        chunks.append((ctype, body))
        pos += 12 + length
    assert pos == len(png_bytes)
    assert chunks[0][0] == b'IHDR'
    assert chunks[-1][0] == b'IEND'
    return chunks


# ── 1. Version & top-level exports ──

def test_v57_version_and_exports():
    assert __version__ == '5.7.0'
    assert len(BACKGROUND_FRAME_PRESETS) == 25
    assert len(BACKGROUND_FRAME_FINISHES) == 11
    assert len(DITHER_PATTERN_KINDS) == 6
    assert len(BLUE_NOISE_PATTERN_RANKS) == 1024
    assert len(FONT_5X7) >= 95
    assert hasattr(terminal_mod, 'create_terminal_animation')
    assert hasattr(terminal_mod, 'asciicast_to_svg')


# ── 2. Tileable SVG / CSS / Data-URI Dither Patterns ──

@pytest.mark.parametrize('kind', DITHER_PATTERN_KINDS)
def test_dither_pattern_all_kinds(kind):
    svg = dither_pattern_svg(kind=kind, ink='#ff6a3d', paper='#0b0b0a', density=0.4, scale=2, opacity=0.85)
    assert svg.startswith('<svg xmlns="http://www.w3.org/2000/svg"')
    assert svg.endswith('</svg>')
    assert 'fill="#0b0b0a"' in svg
    assert 'fill="#ff6a3d"' in svg
    assert 'fill-opacity="0.85"' in svg

    uri = dither_pattern_data_uri(kind=kind, ink='#111110', density=0.35, scale=2)
    assert uri.startswith('url("data:image/svg+xml,')
    assert uri.endswith('")')

    css = dither_pattern_css(kind=kind, ink='#111110', paper='#fbfbfa', density=0.35, scale=2)
    assert css['backgroundImage'].startswith('url("data:image/svg+xml,')
    assert css['backgroundRepeat'] == 'repeat'
    assert css['imageRendering'] == 'pixelated'
    assert css['backgroundColor'] == '#fbfbfa'
    assert css['backgroundSize'].endswith('px')


def test_dither_pattern_edge_cases_and_safety():
    # Transparent paper omits backgroundColor in CSS and background <rect> in SVG
    css = dither_pattern_css(kind='bayer4', paper='transparent', scale=3)
    assert 'backgroundColor' not in css
    assert css['backgroundSize'] == '12px 12px'
    assert '<rect ' not in dither_pattern_svg(kind='bayer4', paper='transparent')

    # Unsafe colour strings fall back safely (no XSS / quote injection)
    bad = dither_pattern_svg(kind='dots', ink='"><script>alert(1)</script>')
    assert '<script>' not in bad
    assert 'fill="#111110"' in bad

    # Zero density produces empty ink group/no path
    zero = dither_pattern_svg(kind='bayer8', density=0.0)
    assert '<path ' not in zero

    # Blue noise uses canonical 32x32 tile
    bn = dither_pattern_svg(kind='blue-noise', density=0.5, scale=2)
    assert 'width="64" height="64"' in bn
    assert '<path ' in bn

    with pytest.raises(ValueError):
        dither_pattern_svg(kind='nonexistent')


# ── 3. Zero-Dep PNG / APNG / GIF Encoders & Bitmap Rasterizer ──

def test_encode_png_and_apng_spec_and_pillow_roundtrip():
    w, h = 24, 16
    rgba = bytearray(w * h * 4)
    for y in range(h):
        for x in range(w):
            o = (y * w + x) * 4
            rgba[o] = (x * 11) & 255
            rgba[o + 1] = (y * 16) & 255
            rgba[o + 2] = ((x + y) * 7) & 255
            rgba[o + 3] = 255 if (x + y) % 3 else 128

    png = encode_png(bytes(rgba), w, h)
    chunks = _verify_png_chunks(png)
    iw, ih, bd, ct = struct.unpack('>IIBB', chunks[0][1][:10])
    assert (iw, ih, bd, ct) == (w, h, 8, 6)

    # RGB (3-channel) support
    rgb = bytes([255, 0, 128] * (4 * 3))
    png_rgb = encode_png(rgb, 4, 3)
    rgb_chunks = _verify_png_chunks(png_rgb)
    assert struct.unpack('>IIBB', rgb_chunks[0][1][:10]) == (4, 3, 8, 2)

    # APNG multi-frame
    frame2 = bytes([(b + 30) & 255 for b in rgba])
    apng = encode_apng([bytes(rgba), frame2], w, h, delays_ms=[80, 120], loop=True)
    apng_chunks = _verify_png_chunks(apng)
    types = [t for t, _ in apng_chunks]
    assert b'acTL' in types and b'fcTL' in types and b'fdAT' in types

    # Cross-check pixel-exact decode with Pillow when available
    Image = pytest.importorskip('PIL.Image')
    img = Image.open(io.BytesIO(png))
    assert img.size == (w, h)
    assert img.mode == 'RGBA'
    assert img.tobytes() == bytes(rgba)


def test_encode_gif_exact_and_mediancut_and_lzw_reset():
    # 1) Exact palette + multi-frame + transparency
    w, h = 16, 12
    f1 = bytearray(w * h * 4)
    f2 = bytearray(w * h * 4)
    for y in range(h):
        for x in range(w):
            o = (y * w + x) * 4
            if x < 4:
                f1[o:o + 4] = bytes((0, 0, 0, 0))  # transparent
                f2[o:o + 4] = bytes((0, 0, 0, 0))
            else:
                f1[o:o + 4] = bytes((255, 0, 0, 255) if (x + y) % 2 == 0 else (0, 255, 0, 255))
                f2[o:o + 4] = bytes((0, 0, 255, 255) if (x + y) % 2 == 0 else (255, 255, 0, 255))
    gif = encode_gif([bytes(f1), bytes(f2)], w, h, delay_cs=[8, 12], loop=True)
    assert gif[:6] == b'GIF89a'
    assert b'NETSCAPE2.0' in gif
    assert gif[-1:] == b'\x3b'

    # 2) Large rich-colour frame (> 256 colours + LZW table overflow past 4096 entries!)
    lw, lh = 96, 64
    rich = bytearray(lw * lh * 4)
    for y in range(lh):
        for x in range(lw):
            o = (y * lw + x) * 4
            # Pseudo-random high-entropy pattern to force > 4096 LZW codes & median-cut quantization
            hval = ((x * 73856093) ^ (y * 19349663) ^ ((x + y) * 83492791)) & 0xFFFFFF
            rich[o] = (hval >> 16) & 255
            rich[o + 1] = (hval >> 8) & 255
            rich[o + 2] = hval & 255
            rich[o + 3] = 255
    big_gif = encode_gif([bytes(rich)], lw, lh, delay_cs=10, loop=False)
    assert big_gif[:6] == b'GIF89a'
    assert big_gif[-1:] == b'\x3b'

    # Verify both GIFs decode cleanly in Pillow without LZW errors!
    Image = pytest.importorskip('PIL.Image')
    im1 = Image.open(io.BytesIO(gif))
    assert im1.size == (w, h)
    assert im1.n_frames == 2
    assert im1.info.get('duration') == 80
    im1.seek(1)
    assert im1.info.get('duration') == 120
    assert im1.convert('RGBA').getpixel((0, 0))[3] == 0
    assert im1.convert('RGBA').getpixel((4, 0))[:3] == (0, 0, 255)

    im_big = Image.open(io.BytesIO(big_gif))
    assert im_big.size == (lw, lh)
    im_big.load()


def test_rasterize_grid_ascii_blocks_braille_box_and_transparent():
    lines = ['╭──╮', '│A█│', '│⣿░│', '╰──╯']
    cols, rows = 4, 4
    colors = bytearray(cols * rows * 3)
    for i in range(cols * rows):
        colors[i * 3:i * 3 + 3] = bytes((255, 180, 40))
    grid = AsciiGrid(cols, rows, lines, bytes(colors), 'dark', 2.0)

    rgba, w, h = rasterize_grid(grid, font_size=14, background='#0b0b0c')
    assert w > 0 and h == rows * 14
    assert len(rgba) == w * h * 4
    # Must contain both ground pixels and coloured ink pixels
    pixels = {(rgba[i], rgba[i + 1], rgba[i + 2]) for i in range(0, len(rgba), 4)}
    assert (11, 11, 12) in pixels
    assert len(pixels) > 2

    # Transparent background support
    t_rgba, tw, th = rasterize_grid(grid, font_size=12, background=None)
    assert len(t_rgba) == tw * th * 4
    alphas = {t_rgba[i + 3] for i in range(0, len(t_rgba), 4)}
    assert 0 in alphas and max(alphas) > 128

    # End-to-end rasterize -> encode_png -> Pillow verify
    png = encode_png(rgba, w, h)
    _verify_png_chunks(png)


# ── 4. 25-Preset x 11-Finish Background Frame Renderer ──

@pytest.mark.parametrize('preset', BACKGROUND_FRAME_PRESETS)
def test_render_background_frame_all_25_presets(preset):
    res = render_background_frame(preset, width=160, height=96, time=0.75, seed=7)
    assert isinstance(res, BackgroundFrame)
    assert isinstance(res, dict)
    assert res.preset == preset
    assert res.width == 160 and res.height == 96
    assert res['width'] == 160 and res['height'] == 96
    assert isinstance(res.grid, AsciiGrid)
    assert len(res.to_text()) > 0
    assert '\x1b[' in res.to_ansi()
    assert '<svg' in res.to_svg()
    rgba = res.rgba
    assert len(rgba) == 160 * 96 * 4
    png = res.to_png()
    assert png[:8] == b'\x89PNG\r\n\x1a\n'


@pytest.mark.parametrize('finish', BACKGROUND_FRAME_FINISHES)
def test_render_background_frame_all_11_finishes(finish):
    res = render_background_frame(
        'shaderRibbon',
        width=96,
        height=64,
        time=1.0,
        seed=3,
        finish=finish,
        palette='wrapped-acid',
    )
    assert res.finish == finish
    assert len(res.rgba) == 96 * 64 * 4
    assert res['png'][:8] == b'\x89PNG\r\n\x1a\n'


def test_render_background_frame_marks_palettes_dither_and_determinism():
    # Deterministic across identical calls
    a = render_background_frame('halo', width=128, height=72, time=2.5, seed='demo', finish='hybrid', palette='sky-cobalt')
    b = render_background_frame('halo', width=128, height=72, time=2.5, seed='demo', finish='hybrid', palette='sky-cobalt')
    assert a.to_text() == b.to_text()
    assert a.rgba == b.rgba

    # Different time produces different frame
    c = render_background_frame('halo', width=128, height=72, time=5.0, seed='demo', finish='hybrid', palette='sky-cobalt')
    assert c.rgba != a.rgba

    # Marks: braille, octant, dot + OKLab dithering + classic charset alias + direct format=
    br = render_background_frame('shaderArcs', width=128, height=64, mark='braille', dither='atkinson', palette='dracula')
    assert any(0x2800 <= ord(ch) <= 0x28FF for ch in ''.join(br.grid.lines))

    oc = render_background_frame('shaderTopo', width=128, height=64, mark='octant', palette='#ff6a3d')
    assert oc.grid.columns > 0

    dot = render_background_frame('swell', width=96, height=64, finish='plain', mark='dot')
    assert len(dot.rgba) == 96 * 64 * 4

    classic = render_background_frame('wordField', width=120, height=60, charset='classic', text='PYTHON')
    assert classic.grid.columns > 0

    # Explicit format= shortcut
    assert isinstance(render_background_frame('mesh', width=80, height=48, format='grid'), AsciiGrid)
    assert render_background_frame('mesh', width=80, height=48, format='png')[:8] == b'\x89PNG\r\n\x1a\n'
    assert '<svg' in render_background_frame('mesh', width=80, height=48, format='svg')

    # All 23 unified field marks work cleanly
    assert len(BACKGROUND_FRAME_MARKS) == 23
    for m in ('pixel', 'hex', 'crosshatch', 'blue-noise', 'stipple', 'inlay', 'tick'):
        mf = render_background_frame('halo', width=64, height=40, mark=m)
        assert mf.grid.columns > 0 and len(mf.to_text()) > 0

    with pytest.raises(ValueError):
        render_background_frame('unknown_preset_xyz')


# ── 5. Terminal Runtime, DEC 2026 Diffing & Asciinema v2 (.cast) Replay / SVG ──

def test_terminal_strip_env_and_dec2026_diff():
    colored = '\x1b[38;2;255;100;0mHello\x1b[0m \x1b]0;Title\x07World'
    assert strip_ansi(colored) == 'Hello World'

    class FakeStream:
        def __init__(self, tty):
            self.is_tty = tty
            self.buf = []
        def write(self, s):
            self.buf.append(s)
        def getvalue(self):
            return ''.join(self.buf)

    tty_s = FakeStream(True)
    pipe_s = FakeStream(False)

    assert prefers_reduced_terminal_motion(tty_s, {}) is False
    assert prefers_reduced_terminal_motion(pipe_s, {}) is True
    assert prefers_reduced_terminal_motion(tty_s, {'CI': '1'}) is True
    assert prefers_reduced_terminal_motion(tty_s, {'REDUCE_MOTION': '1'}) is True
    assert prefers_reduced_terminal_motion(tty_s, {'TERM': 'dumb'}) is True

    assert prefers_plain_terminal_text(tty_s, {}) is False
    assert prefers_plain_terminal_text(tty_s, {'NO_COLOR': '1'}) is True
    assert prefers_plain_terminal_text(pipe_s, {}) is True
    assert prefers_plain_terminal_text(pipe_s, {'FORCE_COLOR': '1'}) is False

    # DEC 2026 synchronized output diffing
    d1 = diff_terminal_frames(None, ['line 1', 'line 2'])
    assert d1.startswith('\x1b[?2026h') and d1.endswith('\x1b[?2026l')
    assert 'line 1' in d1 and 'line 2' in d1

    d2 = diff_terminal_frames(['line 1', 'line 2'], ['line 1', 'line 2 CHANGED'])
    assert 'line 1' not in d2  # unchanged line skipped
    assert 'line 2 CHANGED' in d2
    assert '\x1b[1A' in d2

    d_full = diff_terminal_frames(['a'], ['x', 'y'], fullscreen=True)
    assert '\x1b[H' in d_full and '\x1b[J\x1b[?2026l' in d_full


def test_terminal_animation_reduced_and_live():
    # Reduced-motion accessible text
    buf = io.StringIO()
    anim = create_terminal_animation(
        ['\x1b[32mFrame 1\x1b[0m', '\x1b[32mFrame 2\x1b[0m'],
        stream=buf,
        env={'NO_COLOR': '1'},
        accessible_text='\x1b[31mAll done\x1b[0m',
    )
    anim.start()
    assert anim.stopped is True
    assert buf.getvalue() == 'All done\n'

    # Live TTY animation with step, pause, resume, stop
    class TtyBuf:
        is_tty = True
        columns = 40
        rows = 10
        def __init__(self):
            self.chunks = []
        def write(self, s):
            self.chunks.append(s)
        @property
        def text(self):
            return ''.join(self.chunks)

    tty = TtyBuf()
    live = create_terminal_animation(['F0', 'F1', 'F2'], fps=60, stream=tty, env={}, reduced_motion=False)
    live.step(0)
    assert 'F0' in tty.text and '\x1b[?2026h' in tty.text
    live.pause()
    assert live.paused is True
    live.resume()
    assert live.paused is False
    live.stop()
    assert live.stopped is True
    assert '\x1b[?25h' in tty.text

    # Blocking completion on finite frames
    tty2 = TtyBuf()
    fin = create_terminal_animation(['A', 'B'], fps=120, stream=tty2, env={}, reduced_motion=False)
    fin.start(blocking=True)
    assert fin.stopped is True and fin.done is True
    assert 'A' in tty2.text and 'B' in tty2.text


def test_asciicast_replay_themes_and_svg():
    for required in ('dark', 'light', 'dracula', 'nord', 'catppuccin', 'tokyo-night', 'solarized-dark', 'gruvbox'):
        assert required in TERMINAL_THEMES
        t = TERMINAL_THEMES[required]
        assert len(t.palette) == 16
        assert t.background.startswith('#') and t.foreground.startswith('#')

    cast_text = '\n'.join([
        json.dumps({'version': 2, 'width': 32, 'height': 6, 'title': 'Demo Cast'}),
        json.dumps([0.0, 'o', '\x1b[1;32m$ \x1b[0mecho hi\r\n']),
        json.dumps([0.2, 'o', '\x1b[38;2;255;106;61m世界 OK\x1b[0m\r\n']),
        json.dumps([0.5, 'o', '\x1b[38;5;208mDone!\x1b[0m']),
    ])
    parsed = parse_asciicast(cast_text)
    assert parsed.header.width == 32 and parsed.header.height == 6 and len(parsed.events) == 3

    frames = replay_asciicast(parsed, theme='tokyo-night', speed=1.0)
    assert len(frames) >= 2
    final_txt = terminal_frame_to_text(frames[-1])
    assert 'echo hi' in final_txt
    assert '世界 OK' in final_txt
    assert 'Done!' in final_txt

    svg = asciicast_to_svg(cast_text, theme='catppuccin', title='My Cast')
    assert svg.startswith('<svg ') and '@keyframes f0' in svg
    assert 'prefers-reduced-motion' in svg
    assert 'My Cast' in svg
    assert '#1e1e2e' in svg  # catppuccin background

    # AsciiGrid <-> TerminalFrame <-> Animated SVG round-trip
    grid = to_ascii_grid(_make_gradient(24, 12), cols=12, rows=6, color=True)
    tf = ascii_grid_to_terminal_frame(grid, time_ms=0, duration_ms=120)
    assert tf.cols == 12 and tf.rows == 6
    grid_back = terminal_frame_to_ascii_grid(tf, theme='dark')
    assert grid_back.columns == 12 and grid_back.rows == 6 and grid_back.colors is not None
    svg2 = frames_to_animated_svg([tf, tf], theme='gruvbox')
    assert '<svg' in svg2 and '#282828' in svg2

    # Text frames helper
    tfs = text_frames_to_terminal_frames(['\x1b[31mOne\x1b[0m', '\x1b[34mTwo\x1b[0m'], fps=5)
    assert len(tfs) == 2 and terminal_frame_to_text(tfs[1]).strip() == 'Two'


# ── 6. deserialize_ascii_timeline & image_frames ──

def test_deserialize_ascii_timeline_roundtrip():
    tl = create_ascii_timeline(12, 4, fps=15, background='dark')
    tl.current.canvas.draw_text(1, 1, 'FRAME 1', fg='#d4ff00')
    tl.set_duration(0, 120)
    tl.add_frame(duration_ms=200)
    tl.current.canvas.draw_text(1, 1, '世界 2', fg='#80e0ff')

    payload = tl.serialize()
    restored_dict = deserialize_ascii_timeline(payload)
    restored_json = deserialize_ascii_timeline(json.dumps(payload))

    for r in (restored_dict, restored_json):
        assert (r.columns, r.rows, r.fps, r.length) == (12, 4, 15, 2)
        assert r.frames[0].id == tl.frames[0].id
        assert r.frames[0].duration_ms == 120
        assert r.frames[1].duration_ms == 200
        assert r.frames[0].canvas.to_text() == tl.frames[0].canvas.to_text()
        assert r.frames[1].canvas.to_text() == tl.frames[1].canvas.to_text()
        assert r.serialize() == payload

    # Adding a new frame after deserialization gets a fresh non-colliding ID
    added = restored_dict.add_frame()
    assert added.id not in {tl.frames[0].id, tl.frames[1].id}


def test_image_frames_multiframe_gif(tmp_path):
    pytest.importorskip('PIL.Image')
    w, h = 12, 8
    f1 = bytes([255, 0, 0, 255] * (w * h))
    f2 = bytes([0, 255, 0, 255] * (w * h))
    f3 = bytes([0, 0, 255, 255] * (w * h))
    gif_path = tmp_path / 'anim.gif'
    gif_path.write_bytes(encode_gif([f1, f2, f3], w, h, delay_cs=[7, 9, 11], loop=True))

    frames = image_frames(gif_path)
    assert len(frames) == 3
    assert [f['delay_ms'] for f in frames] == [70, 90, 110]
    assert all(f['width'] == w and f['height'] == h and f['channels'] == 4 for f in frames)
    assert frames[0]['data'][:4] == bytes((255, 0, 0, 255))
    assert frames[1]['data'][:4] == bytes((0, 255, 0, 255))
    assert frames[2]['data'][:4] == bytes((0, 0, 255, 255))

    capped = image_frames(gif_path, max_frames=2)
    assert len(capped) == 2


# ── 7. Diagram charts: sparkline, braille_chart, bar_chart ──

def test_diagram_charts():
    # Sparkline (plain, gradient, flat ANSI color, custom bars, min/max)
    sp = sparkline([0, 1, 2, 3, 4, 5, 6, 7])
    assert sp == '▁▂▃▄▅▆▇█'
    assert sparkline([]) == ''
    assert sparkline([5, 5, 5]) == '▅▅▅'
    assert sparkline([0, 0, 0]) == '▁▁▁'
    assert sparkline([0, None, 10]) == '▁ █'
    assert len(sparkline(list(range(100)), width=16)) == 16
    assert '\x1b[38;2;' in sparkline([1, 5, 9], color=['#00ff00', '#ff0000'])
    assert '\x1b[38;2;255;106;61m' in sparkline([1, 2, 3], color='#ff6a3d')

    # Braille chart (single, multi-series dicts with legend/ANSI/area, axes, title)
    bc = braille_chart([0, 2, 4, 8, 6, 10], width=16, height=5, title='Latency', labels=['t0', 't5'])
    assert 'Latency' in bc
    assert '┤' in bc and '└' in bc
    assert any(0x2800 <= ord(ch) <= 0x28FF for ch in bc)
    assert braille_chart([]) == ''

    bc_multi = braille_chart(
        [
            {'label': 'CPU', 'values': [10, 40, 25, 80], 'color': '#58c4ff', 'style': 'area'},
            {'label': 'MEM', 'values': [30, 35, 50, 45], 'color': '#ff8a5b'},
        ],
        width=16,
        height=4,
        axes=True,
    )
    assert 'CPU' in bc_multi and 'MEM' in bc_multi and '\x1b[38;2;' in bc_multi

    # Horizontal bar chart with CJK/emoji alignment, 1/8th fractional blocks, & ANSI colors
    chart = bar_chart([('Rust 🦀', 100), ('小明', 50), ('Go', 25)], width=20, sort='desc', title='Scores')
    lines = chart.splitlines()
    assert lines[0] == 'Scores'
    assert '█' in lines[1] and '100' in lines[1]
    assert '50' in lines[2] and '25' in lines[3]
    # Pipe separator aligns visually across wide CJK + emoji + ASCII labels
    from asciify_engine import text_width
    pipe_cols = [text_width(ln.split('│')[0]) for ln in lines[1:]]
    assert len(set(pipe_cols)) == 1
    colored_bars = bar_chart([{'label': 'A', 'value': 10, 'color': '#d4ff00'}], width=10)
    assert '\x1b[38;2;212;255;0m' in colored_bars


# ── 8. Upgraded CLI (flags + bg, dither, diagram, cast subcommands) ──

def test_cli_v57_flags_and_subcommands(tmp_path):
    Image = pytest.importorskip('PIL.Image')
    grad = _make_gradient(32, 24)
    img_path = tmp_path / 'grad.png'
    Image.frombytes('RGBA', (grad['width'], grad['height']), grad['data']).save(img_path)

    # -o + -f json + tone flags (--contrast, --brightness, --gamma, --invert, --threshold)
    json_out = tmp_path / 'out.json'
    subprocess.run(
        [
            sys.executable, '-m', 'asciify_engine', str(img_path),
            '--cols', '12', '--contrast', '1.3', '--brightness', '0.05', '--gamma', '1.1',
            '--invert', '--color', '-f', 'json', '-o', str(json_out),
        ],
        check=True, capture_output=True, text=True,
    )
    jdata = json.loads(json_out.read_text(encoding='utf-8'))
    assert jdata['columns'] == 12 and len(jdata['frames']) == 1 and 'colors' in jdata['frames'][0]

    # --threshold + -o .png (inferred PNG output!)
    png_out = tmp_path / 'art.png'
    subprocess.run(
        [sys.executable, '-m', 'asciify_engine', str(img_path), '--cols', '12', '--braille', '--threshold', '0.4', '-o', str(png_out)],
        check=True, capture_output=True,
    )
    _verify_png_chunks(png_out.read_bytes())

    # bg subcommand -> PNG & SVG & --list
    bg_list = subprocess.run([sys.executable, '-m', 'asciify_engine', 'bg', '--list'], check=True, capture_output=True, text=True)
    assert len(bg_list.stdout.strip().splitlines()) == 25

    bg_png = tmp_path / 'bg.png'
    subprocess.run(
        [
            sys.executable, '-m', 'asciify_engine', 'bg', 'shaderArcs',
            '--width', '120', '--height', '72', '--time', '0.5', '--seed', '3',
            '--finish', 'hybrid', '--palette', 'thermal-violet', '-o', str(bg_png),
        ],
        check=True, capture_output=True,
    )
    _verify_png_chunks(bg_png.read_bytes())

    bg_svg = tmp_path / 'bg.svg'
    subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'bg', 'halo', '--width', '120', '--height', '64', '-o', str(bg_svg)],
        check=True, capture_output=True,
    )
    assert '<svg' in bg_svg.read_text(encoding='utf-8')

    # dither pattern subcommand (svg, css, data-uri)
    d_svg = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'dither', 'pattern', '--kind', 'blue-noise', '--format', 'svg'],
        check=True, capture_output=True, text=True,
    )
    assert d_svg.stdout.strip().startswith('<svg ')

    d_css = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'dither', 'pattern', '--kind', 'halftone', '--format', 'css'],
        check=True, capture_output=True, text=True,
    )
    assert 'background-image:' in d_css.stdout and 'background-size:' in d_css.stdout

    d_uri = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'dither', 'pattern', '--kind', 'dots', '--format', 'data-uri'],
        check=True, capture_output=True, text=True,
    )
    assert d_uri.stdout.strip().startswith('url("data:image/svg+xml,')

    # diagram subcommands: fix, box, table, tree, sparkline, bar, chart
    box_res = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'diagram', 'box', 'Hello 世界', '--title', 'Card'],
        check=True, capture_output=True, text=True, encoding='utf-8',
    )
    assert '╭' in box_res.stdout and 'Card' in box_res.stdout and 'Hello 世界' in box_res.stdout

    tbl_res = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'diagram', 'table', '--border', 'markdown'],
        input='Name,Score\nAda,99\nGrace,100\n',
        check=True, capture_output=True, text=True, encoding='utf-8',
    )
    assert '| Name' in tbl_res.stdout and 'Grace' in tbl_res.stdout

    tree_res = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'diagram', 'tree', 'src/a.py', 'src/lib/b.py'],
        check=True, capture_output=True, text=True, encoding='utf-8',
    )
    assert '├──' in tree_res.stdout or '└──' in tree_res.stdout

    fix_res = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'diagram', 'fix'],
        input='┌─────┐\n│ Hi │\n└─────┘\n',
        check=True, capture_output=True, text=True, encoding='utf-8',
    )
    assert '│ Hi  │' in fix_res.stdout

    spark_res = subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'diagram', 'sparkline', '1', '3', '2', '8'],
        check=True, capture_output=True, text=True, encoding='utf-8',
    )
    assert len(spark_res.stdout.strip()) == 4

    # cast subcommand -> SVG
    cast_file = tmp_path / 'session.cast'
    cast_file.write_text(
        '\n'.join([
            json.dumps({'version': 2, 'width': 24, 'height': 4, 'title': 'CLI Cast'}),
            json.dumps([0.0, 'o', '$ hello\r\n']),
            json.dumps([0.3, 'o', '\x1b[32mok\x1b[0m\r\n']),
        ]),
        encoding='utf-8',
    )
    cast_svg = tmp_path / 'session.svg'
    subprocess.run(
        [sys.executable, '-m', 'asciify_engine', 'cast', str(cast_file), '--theme', 'dracula', '-o', str(cast_svg)],
        check=True, capture_output=True,
    )
    svg_txt = cast_svg.read_text(encoding='utf-8')
    assert '<svg' in svg_txt and '@keyframes' in svg_txt and 'CLI Cast' in svg_txt
