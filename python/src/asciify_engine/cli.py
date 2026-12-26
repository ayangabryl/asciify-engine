"""asciify-py: images to ASCII/braille/octant/PNG/GIF/JSON, 25-preset procedural backgrounds,
zero-WebGL SVG/CSS dither patterns, aligned text diagrams & charts, and asciinema .cast to SVG.

    asciify-py photo.jpg -w 80 [--mode shape|tone|braille|half|quad|sextant|octant] [--dither ALG] [--palette PAL] [--color] [-o out.png|svg|json]
    asciify-py --fix diagram.txt
    asciify-py bg <preset> [--time T] [--seed S] [--finish F] [--palette P] [-o out.png|svg|txt]
    asciify-py dither pattern [--kind bayer8|blue-noise|halftone|lines|dots] [--format svg|css|data-uri]
    asciify-py diagram <fix|box|table|tree|sparkline|bar|chart> ...
    asciify-py cast <file.cast> [-o out.svg]
"""
import argparse
import csv
import io
import json
import os
import sys
from typing import Any, Dict, List, Optional, Sequence

from . import __version__
from .diagram import BORDERS, bar_chart, box, braille_chart, fix_diagram, sparkline, table, tree
from .headless import (
    BACKGROUND_FRAME_FINISHES,
    BACKGROUND_FRAME_MARKS,
    BACKGROUND_FRAME_PRESETS,
    DITHER_ALIASES,
    DITHER_PATTERN_KINDS,
    STUDIO_DITHER_SET,
    dither_pattern_css,
    dither_pattern_data_uri,
    dither_pattern_svg,
    encode_gif,
    encode_png,
    grid_to_ansi,
    grid_to_html,
    grid_to_svg,
    grid_to_text,
    grids_to_animated_svg,
    image_frames,
    image_pixels,
    rasterize_grid,
    render_background_frame,
    to_ascii_grid,
    to_block_grid,
)
from .headless.grid import resolve_headless_dither_palette
from .terminal import (
    TERMINAL_THEMES,
    asciicast_to_svg,
    replay_asciicast,
    terminal_frame_to_ascii_grid,
    terminal_frame_to_text,
)

BLOCK_MODES = ('braille', 'half', 'quad', 'sextant', 'octant')
ALL_MODES = ('shape', 'tone', *BLOCK_MODES)
VALID_DITHERS = frozenset({'diffuse', 'ordered', 'none', 'false', *STUDIO_DITHER_SET, *DITHER_ALIASES})
SUBCOMMANDS = ('bg', 'dither', 'diagram', 'cast')

_EXT_TO_FORMAT = {
    '.txt': 'text',
    '.text': 'text',
    '.asc': 'text',
    '.ans': 'ansi',
    '.ansi': 'ansi',
    '.svg': 'svg',
    '.html': 'html',
    '.htm': 'html',
    '.json': 'json',
    '.png': 'png',
    '.gif': 'gif',
}


def _infer_format(output_path: Optional[str]) -> Optional[str]:
    if not output_path:
        return None
    _, ext = os.path.splitext(output_path)
    return _EXT_TO_FORMAT.get(ext.lower())


def _parse_dither(raw: Optional[str]):
    if raw is None:
        return None
    low = raw.strip().lower()
    if low not in VALID_DITHERS:
        valid = ', '.join(sorted({'diffuse', 'ordered', 'none', *STUDIO_DITHER_SET}))
        raise argparse.ArgumentTypeError(f'Unknown --dither {raw!r}; choose from: {valid}')
    if low in ('none', 'false'):
        return False
    return low


def _write_text(content: str, output_path: Optional[str], *, trailing_newline: bool = True) -> None:
    payload = content + ('\n' if trailing_newline and not content.endswith('\n') else '')
    if output_path and output_path != '-':
        parent = os.path.dirname(os.path.abspath(output_path))
        if parent:
            os.makedirs(parent, exist_ok=True)
        with open(output_path, 'w', encoding='utf-8') as f:
            f.write(payload)
    else:
        sys.stdout.write(payload)


def _write_bytes(payload: bytes, output_path: Optional[str]) -> None:
    if output_path and output_path != '-':
        parent = os.path.dirname(os.path.abspath(output_path))
        if parent:
            os.makedirs(parent, exist_ok=True)
        with open(output_path, 'wb') as f:
            f.write(payload)
    else:
        sys.stdout.buffer.write(payload)


def _read_text_input(path: Optional[str]) -> str:
    if path and path != '-':
        with open(path, encoding='utf-8') as f:
            return f.read()
    return sys.stdin.read()


def _invert_pixels(pixels: Dict[str, Any]) -> Dict[str, Any]:
    channels = int(pixels.get('channels', 4))
    data = bytearray(pixels['data'])
    rgb_ch = min(3, channels)
    for i in range(0, len(data), channels):
        for k in range(rgb_ch):
            data[i + k] = 255 - data[i + k]
    return {**pixels, 'data': bytes(data)}


def _tone_pixels(pixels: Dict[str, Any], contrast: float, brightness: float, gamma: float) -> Dict[str, Any]:
    channels = int(pixels.get('channels', 4))
    data = bytearray(pixels['data'])
    inv_g = 1.0 / max(0.05, gamma)
    lut = bytearray(256)
    for v in range(256):
        t = (v / 255.0 - 0.5) * contrast + 0.5 + brightness
        t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
        lut[v] = max(0, min(255, int(round(255.0 * (t ** inv_g)))))
    rgb_ch = min(3, channels)
    for i in range(0, len(data), channels):
        for k in range(rgb_ch):
            data[i + k] = lut[data[i + k]]
    return {**pixels, 'data': bytes(data)}


def _threshold_pixels(pixels: Dict[str, Any], threshold: float) -> Dict[str, Any]:
    channels = int(pixels.get('channels', 4))
    data = bytearray(pixels['data'])
    cut = max(0.0, min(1.0, float(threshold))) * 255.0
    rgb_ch = min(3, channels)
    for i in range(0, len(data), channels):
        if rgb_ch == 1:
            lum = float(data[i])
        else:
            lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
        v = 255 if lum >= cut else 0
        for k in range(rgb_ch):
            data[i + k] = v
    return {**pixels, 'data': bytes(data)}


def _grids_to_json(grids: Sequence[Any], delays: Sequence[int]) -> str:
    first = grids[0]
    frames_out = []
    for idx, g in enumerate(grids):
        entry: Dict[str, Any] = {
            'lines': list(g.lines),
            'delay': int(delays[idx]) if idx < len(delays) else 0,
        }
        if g.colors is not None:
            entry['colors'] = list(g.colors)
        if getattr(g, 'backgrounds', None) is not None:
            entry['backgrounds'] = list(g.backgrounds)
        frames_out.append(entry)
    payload = {
        'columns': first.columns,
        'rows': first.rows,
        'background': first.background,
        'cellAspect': first.cell_aspect,
        'lines': list(first.lines),
        'frames': frames_out,
    }
    return json.dumps(payload)


def _format_css_rules(style: Dict[str, str]) -> str:
    key_map = {
        'backgroundImage': 'background-image',
        'backgroundSize': 'background-size',
        'backgroundRepeat': 'background-repeat',
        'imageRendering': 'image-rendering',
        'backgroundColor': 'background-color',
    }
    return '\n'.join(f'{key_map.get(k, k)}: {v};' for k, v in style.items())


# ── Subcommand handlers ──

def _run_bg(argv: Sequence[str]) -> int:
    p = argparse.ArgumentParser(
        prog='asciify-py bg',
        description='Render any of the 25 curated procedural backgrounds deterministically (zero DOM/WebGL).',
    )
    p.add_argument('preset', nargs='?', help='background preset name (use --list to see all 25 presets)')
    p.add_argument('--list', action='store_true', help='list all 25 curated background presets and exit')
    p.add_argument('-w', '--width', type=int, default=640, help='pixel width for PNG/GIF output (default 640)')
    p.add_argument('-H', '--height', type=int, default=360, help='pixel height for PNG/GIF output (default 360)')
    p.add_argument('--cols', '--columns', dest='cols', type=int, help='character grid columns')
    p.add_argument('--rows', type=int, help='character grid rows')
    p.add_argument('--time', type=float, default=0.0, help='deterministic simulation timestamp in seconds (default 0.0)')
    p.add_argument('--seed', default='0', help='deterministic seed (number or string)')
    p.add_argument('--finish', choices=BACKGROUND_FRAME_FINISHES, default=None, help='unified surface finish (11 built-ins)')
    p.add_argument('--palette', default=None, help='palette name, single #hex, or comma-separated hex stops')
    p.add_argument('--mark', choices=BACKGROUND_FRAME_MARKS, default=None, help='cell mark geometry (all 23 field marks)')
    p.add_argument('-c', '--charset', default=None, help='character set name or custom ramp')
    p.add_argument('--dither', default=None, help='dither flag or OKLab algorithm name')
    p.add_argument('--text', default=None, help='word/phrase for wordField preset')
    p.add_argument('--background', '--bg', dest='background', default=None, help='override ground #hex colour')
    p.add_argument('--color', action='store_true', help='default stdout format to truecolor ANSI')
    p.add_argument('-f', '--format', choices=('text', 'ansi', 'svg', 'html', 'json', 'png', 'gif'), default=None, help='output format')
    p.add_argument('-o', '--output', default=None, help='output file path (extension infers format when -f omitted)')
    args = p.parse_args(argv)

    if args.list:
        _write_text('\n'.join(BACKGROUND_FRAME_PRESETS), args.output)
        return 0
    if not args.preset:
        p.print_usage(sys.stderr)
        return 2

    seed_val: Any = args.seed
    try:
        seed_val = float(args.seed)
    except (TypeError, ValueError):
        seed_val = str(args.seed)

    dither_val: Any = None
    if args.dither is not None:
        low = args.dither.strip().lower()
        if low in ('true', '1', 'yes'):
            dither_val = True
        elif low in ('false', '0', 'none'):
            dither_val = False
        else:
            dither_val = low

    fmt = args.format or _infer_format(args.output) or ('ansi' if args.color else 'text')
    try:
        frame = render_background_frame(
            args.preset,
            width=args.width,
            height=args.height,
            time=args.time,
            seed=seed_val,
            finish=args.finish,
            palette=args.palette,
            mark=args.mark,
            charset=args.charset,
            dither=dither_val,
            cols=args.cols,
            rows=args.rows,
            text=args.text,
            background=args.background,
        )
    except ValueError as error:
        print(f'asciify-py bg: {error}', file=sys.stderr)
        return 1

    try:
        if fmt == 'png':
            _write_bytes(frame.to_png(), args.output)
        elif fmt == 'gif':
            _write_bytes(frame.to_gif(), args.output)
        elif fmt == 'svg':
            _write_text(frame.to_svg(), args.output)
        elif fmt == 'html':
            _write_text(frame.to_html(), args.output)
        elif fmt == 'ansi':
            _write_text(frame.to_ansi(), args.output)
        elif fmt == 'json':
            _write_text(_grids_to_json([frame.grid], [0]), args.output)
        else:
            _write_text(frame.to_text(), args.output)
    except OSError as error:
        print(f'asciify-py bg: {error}', file=sys.stderr)
        return 1
    return 0


def _run_dither(argv: Sequence[str]) -> int:
    # Support both `asciify-py dither pattern ...` and `asciify-py dither ...`.
    rest = list(argv)
    if rest and rest[0] == 'pattern':
        rest = rest[1:]
    p = argparse.ArgumentParser(
        prog='asciify-py dither pattern',
        description='Generate zero-WebGL tileable SVG/CSS/data-URI dither patterns.',
    )
    p.add_argument('--kind', choices=DITHER_PATTERN_KINDS, default='bayer8', help='pattern geometry (default bayer8)')
    p.add_argument('--ink', default='#111110', help='ink colour (default #111110)')
    p.add_argument('--paper', default='transparent', help='paper/ground colour (default transparent)')
    p.add_argument('--density', type=float, default=0.35, help='fill density 0..1 (default 0.35)')
    p.add_argument('--scale', type=float, default=2.0, help='dither pixel size in px, 1..16 (default 2)')
    p.add_argument('--opacity', type=float, default=1.0, help='ink opacity 0..1 (default 1)')
    p.add_argument('--dot-scale', dest='dot_scale', type=float, default=0.85, help='dot radius factor for halftone/dots (default 0.85)')
    p.add_argument('-f', '--format', choices=('svg', 'css', 'data-uri', 'json'), default='svg', help='output format (default svg)')
    p.add_argument('-o', '--output', default=None, help='output file path')
    args = p.parse_args(rest)

    opts = dict(
        kind=args.kind,
        ink=args.ink,
        paper=args.paper,
        density=args.density,
        scale=args.scale,
        opacity=args.opacity,
        dot_scale=args.dot_scale,
    )
    try:
        if args.format == 'svg':
            out = dither_pattern_svg(**opts)
        elif args.format == 'data-uri':
            out = dither_pattern_data_uri(**opts)
        elif args.format == 'json':
            out = json.dumps(dither_pattern_css(**opts), indent=2)
        else:
            out = _format_css_rules(dither_pattern_css(**opts))
        _write_text(out, args.output)
    except (OSError, ValueError) as error:
        print(f'asciify-py dither: {error}', file=sys.stderr)
        return 1
    return 0


def _parse_numbers(tokens: Sequence[str]) -> List[float]:
    raw_items: List[str] = []
    for tok in tokens:
        for part in tok.replace(',', ' ').split():
            if part:
                raw_items.append(part)
    return [float(x) for x in raw_items]


def _run_diagram(argv: Sequence[str]) -> int:
    p = argparse.ArgumentParser(
        prog='asciify-py diagram',
        description='Aligned Unicode text diagrams and charts (fix, box, table, tree, sparkline, bar, chart).',
    )
    sub = p.add_subparsers(dest='action', required=True)

    p_fix = sub.add_parser('fix', help='line up a box-drawing diagram')
    p_fix.add_argument('input', nargs='?', help='diagram file (omit or - for stdin)')
    p_fix.add_argument('-o', '--output', default=None)

    p_box = sub.add_parser('box', help='wrap text in an aligned Unicode box')
    p_box.add_argument('input', nargs='?', help='text or file path (omit or - for stdin)')
    p_box.add_argument('--title', default=None)
    p_box.add_argument('--border', choices=(*BORDERS.keys(), 'none'), default='rounded')
    p_box.add_argument('--width', type=int, default=None)
    p_box.add_argument('--align', choices=('left', 'center', 'right'), default='left')
    p_box.add_argument('--padding', type=int, default=None)
    p_box.add_argument('-o', '--output', default=None)

    p_table = sub.add_parser('table', help='render JSON or CSV/TSV rows as an aligned table')
    p_table.add_argument('input', nargs='?', help='JSON/CSV file (omit or - for stdin)')
    p_table.add_argument('--border', choices=(*BORDERS.keys(), 'markdown', 'none'), default='single')
    p_table.add_argument('--no-header', dest='header', action='store_false', default=True)
    p_table.add_argument('--rules', action='store_true')
    p_table.add_argument('--padding', type=int, default=1)
    p_table.add_argument('-o', '--output', default=None)

    p_tree = sub.add_parser('tree', help='render JSON or slash-delimited paths as a tree')
    p_tree.add_argument('input', nargs='*', help='file path, paths, or omit for stdin')
    p_tree.add_argument('--style', choices=('unicode', 'ascii'), default='unicode')
    p_tree.add_argument('-o', '--output', default=None)

    p_spark = sub.add_parser('sparkline', help='render a single-line Unicode sparkline')
    p_spark.add_argument('values', nargs='*', help='numbers (or stdin)')
    p_spark.add_argument('--width', type=int, default=None)
    p_spark.add_argument('-o', '--output', default=None)

    p_bar = sub.add_parser('bar', help='render a horizontal Unicode bar chart from JSON or label=value pairs')
    p_bar.add_argument('input', nargs='*', help='JSON file, label=value pairs, or stdin')
    p_bar.add_argument('--width', type=int, default=30)
    p_bar.add_argument('--title', default=None)
    p_bar.add_argument('--sort', choices=('asc', 'desc'), default=None)
    p_bar.add_argument('-o', '--output', default=None)

    p_chart = sub.add_parser('chart', help='render a 2x4 Braille line chart')
    p_chart.add_argument('values', nargs='*', help='numbers (or stdin)')
    p_chart.add_argument('--width', type=int, default=40)
    p_chart.add_argument('--height', type=int, default=8)
    p_chart.add_argument('--title', default=None)
    p_chart.add_argument('--fill', action='store_true')
    p_chart.add_argument('--no-axis', dest='y_axis', action='store_false', default=True)
    p_chart.add_argument('-o', '--output', default=None)

    args = p.parse_args(argv)
    try:
        if args.action == 'fix':
            text = _read_text_input(args.input)
            res = fix_diagram(text)
            _write_text(res.text, args.output)
            print(f'{res.boxes} box{"" if res.boxes == 1 else "es"}, {res.changed} line{"" if res.changed == 1 else "s"} changed', file=sys.stderr)
            return 0

        if args.action == 'box':
            if args.input is None or args.input == '-':
                text = sys.stdin.read().rstrip('\n')
            elif os.path.isfile(args.input):
                text = _read_text_input(args.input).rstrip('\n')
            else:
                text = args.input
            out = box(text, border=args.border, padding=args.padding, title=args.title, align=args.align, width=args.width)
            _write_text(out, args.output)
            return 0

        if args.action == 'table':
            raw = _read_text_input(args.input).strip()
            if not raw:
                return 0
            if raw.startswith('['):
                rows = json.loads(raw)
            else:
                delim = '\t' if '\t' in raw.splitlines()[0] else ','
                rows = list(csv.reader(io.StringIO(raw), delimiter=delim))
            out = table(rows, header=args.header, border=args.border, padding=args.padding, rules=args.rules)
            _write_text(out, args.output)
            return 0

        if args.action == 'tree':
            if not args.input or args.input == ['-']:
                raw = sys.stdin.read().strip()
                data: Any = json.loads(raw) if raw.startswith(('{', '[')) else [ln.strip() for ln in raw.splitlines() if ln.strip()]
            elif len(args.input) == 1 and os.path.isfile(args.input[0]):
                raw = _read_text_input(args.input[0]).strip()
                data = json.loads(raw) if raw.startswith(('{', '[')) else [ln.strip() for ln in raw.splitlines() if ln.strip()]
            else:
                data = list(args.input)
            out = tree(data, style=args.style)
            _write_text(out, args.output)
            return 0

        if args.action == 'sparkline':
            tokens = args.values if args.values else [sys.stdin.read()]
            vals = _parse_numbers(tokens)
            _write_text(sparkline(vals, width=args.width), args.output)
            return 0

        if args.action == 'bar':
            if not args.input or args.input == ['-']:
                raw = sys.stdin.read().strip()
                items: Any = json.loads(raw) if raw.startswith(('{', '[')) else [
                    (part.split('=', 1)[0].strip(), float(part.split('=', 1)[1]))
                    for part in raw.splitlines() if '=' in part
                ]
            elif len(args.input) == 1 and os.path.isfile(args.input[0]):
                raw = _read_text_input(args.input[0]).strip()
                items = json.loads(raw)
            else:
                items = []
                for tok in args.input:
                    if '=' in tok:
                        k, v = tok.split('=', 1)
                        items.append((k, float(v)))
                    else:
                        items.append(float(tok))
            out = bar_chart(items, width=args.width, title=args.title, sort=args.sort)
            _write_text(out, args.output)
            return 0

        if args.action == 'chart':
            tokens = args.values if args.values else [sys.stdin.read()]
            vals = _parse_numbers(tokens)
            out = braille_chart(vals, width=args.width, height=args.height, title=args.title, fill=args.fill, y_axis=args.y_axis)
            _write_text(out, args.output)
            return 0
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f'asciify-py diagram: {error}', file=sys.stderr)
        return 1
    return 0


def _run_cast(argv: Sequence[str]) -> int:
    p = argparse.ArgumentParser(
        prog='asciify-py cast',
        description='Replay an asciinema v2 (.cast) recording to animated SVG, GIF, PNG, or plain text.',
    )
    p.add_argument('input', help='asciinema v2 .cast file (or - for stdin)')
    p.add_argument('-o', '--output', default=None, help='output file path (default stdout)')
    p.add_argument('-f', '--format', choices=('svg', 'text', 'gif', 'png'), default=None, help='output format (default svg or inferred from -o)')
    p.add_argument('--theme', choices=tuple(TERMINAL_THEMES.keys()), default='dark', help='terminal colour theme (default dark)')
    p.add_argument('--speed', type=float, default=1.0, help='playback speed multiplier (default 1.0)')
    p.add_argument('--max-idle', dest='max_idle', type=float, default=None, help='cap pauses in seconds')
    p.add_argument('--min-frame-ms', dest='min_frame_ms', type=int, default=40, help='minimum ms between frames (default 40)')
    p.add_argument('--font-size', dest='font_size', type=float, default=14.0, help='font size in px (default 14)')
    p.add_argument('--title', default=None, help='optional window title')
    p.add_argument('--no-window', dest='window', action='store_false', default=True, help='omit terminal window chrome')
    p.add_argument('--no-loop', dest='loop', action='store_false', default=True, help='play once instead of looping')
    args = p.parse_args(argv)

    fmt = args.format or _infer_format(args.output) or 'svg'
    try:
        raw = _read_text_input(args.input)
        if fmt == 'svg':
            svg = asciicast_to_svg(
                raw,
                speed=args.speed,
                max_idle=args.max_idle,
                min_frame_ms=args.min_frame_ms,
                theme=args.theme,
                font_size=args.font_size,
                title=args.title,
                window=args.window,
                loop=args.loop,
            )
            _write_text(svg, args.output)
        else:
            frames = replay_asciicast(
                raw,
                speed=args.speed,
                max_idle=args.max_idle,
                min_frame_ms=args.min_frame_ms,
                theme=args.theme,
            )
            if fmt == 'text':
                _write_text(terminal_frame_to_text(frames[-1]), args.output)
            else:
                theme_obj = TERMINAL_THEMES[args.theme]
                if fmt == 'png':
                    grid = terminal_frame_to_ascii_grid(frames[-1], theme=args.theme)
                    rgba, w, h = rasterize_grid(grid, font_size=int(round(args.font_size)), background=theme_obj.background, ink=theme_obj.foreground)
                    _write_bytes(encode_png(rgba, w, h), args.output)
                else:
                    rasters = []
                    delays_cs = []
                    w = h = 0
                    for fr in frames:
                        g = terminal_frame_to_ascii_grid(fr, theme=args.theme)
                        rgba, w, h = rasterize_grid(g, font_size=int(round(args.font_size)), background=theme_obj.background, ink=theme_obj.foreground)
                        rasters.append(rgba)
                        delays_cs.append(max(2, int(round(fr.duration_ms / 10.0))))
                    _write_bytes(encode_gif(rasters, w, h, delay_cs=delays_cs, loop=args.loop), args.output)
    except (OSError, ValueError) as error:
        print(f'asciify-py cast: {error}', file=sys.stderr)
        return 1
    return 0


# ── Main image / --fix parser ──

def _parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog='asciify-py',
        description=(
            'An image to ASCII, braille, Unicode 16.0 octants, PNG/GIF/SVG/JSON; or subcommands: '
            'bg (25 procedural backgrounds), dither pattern (SVG/CSS tiles), diagram (fix/box/table/tree/charts), '
            'cast (asciinema .cast to SVG).'
        ),
    )
    p.add_argument('input', nargs='?', help="an image file (needs Pillow: pip install 'asciify-engine[image]'), a subcommand (bg, dither, diagram, cast), or with --fix a diagram file")
    p.add_argument('-w', '--width', '--columns', '--cols', dest='width', type=int, default=80, help='characters across (default 80)')
    p.add_argument('-r', '--rows', type=int, help='rows (default from the picture and the cell aspect)')
    p.add_argument('-m', '--mode', choices=ALL_MODES, default=None, help='rendering mode (shape, tone, braille, half, quad, sextant, octant)')
    p.add_argument('--shape', dest='mode_flag', action='store_const', const='shape', help='stroke-matched ASCII characters (default)')
    p.add_argument('--tone', dest='mode_flag', action='store_const', const='tone', help='pick characters by brightness alone, the classic ramp')
    blocks = p.add_mutually_exclusive_group()
    for mode in BLOCK_MODES:
        blocks.add_argument(f'--{mode}', dest='block', action='store_const', const=mode, help=f'{mode} characters')
    p.add_argument('--dither', type=_parse_dither, default=None, help='dither mode: diffuse, ordered, none, or any of the 19 OKLab dither engines')
    p.add_argument('--palette', help='palette name (e.g. dracula, sky-cobalt, pico8, nord), single #hex, or comma-separated hex colors (#000,#fff)')
    p.add_argument('--color', action='store_true', help='keep the colours (ANSI truecolor by default)')
    p.add_argument('--256', dest='color_256', action='store_true', help='use OKLab-matched 256-colour ANSI output (implies --color)')
    p.add_argument('--light', action='store_true', help='for a light background: dark characters')
    p.add_argument('-c', '--charset', help='character set name (31 built-ins like kanji, dots, blocks, photo) or custom ramp')
    p.add_argument('--contrast', type=float, default=None, help='contrast multiplier (default 1.0)')
    p.add_argument('--brightness', type=float, default=None, help='brightness shift (-1.0 to 1.0)')
    p.add_argument('--gamma', type=float, default=None, help='gamma curve (0.1 to 5.0)')
    p.add_argument('--invert', action='store_true', help='invert input pixel tones before conversion')
    p.add_argument('--threshold', type=float, default=None, help='binary threshold 0..1 (block modes & tone thresholding)')
    p.add_argument('--font-size', dest='font_size', type=int, default=12, help='cell height in px for PNG/GIF rasterization (default 12)')
    p.add_argument('-f', '--format', choices=('text', 'ansi', 'svg', 'html', 'json', 'png', 'gif'), help='output format (default text, or ansi with --color, or inferred from -o)')
    p.add_argument('-o', '--output', default=None, help='write output to a file path instead of stdout')
    p.add_argument('--fix', action='store_true', help='line up a box-drawing diagram instead')
    p.add_argument('--version', action='version', version=f'asciify-py {__version__}')
    return p


def _convert_frame_pixels(pixels: Dict[str, Any], args, mode: str, use_color: bool, previous=None):
    pic = _invert_pixels(pixels) if args.invert else pixels
    bg = 'light' if args.light else 'dark'
    if mode in BLOCK_MODES:
        if args.contrast is not None or args.brightness is not None or args.gamma is not None:
            pic = _tone_pixels(
                pic,
                1.0 if args.contrast is None else args.contrast,
                0.0 if args.brightness is None else args.brightness,
                1.0 if args.gamma is None else args.gamma,
            )
        opts: Dict[str, Any] = {
            'columns': args.width,
            'rows': args.rows,
            'mode': mode,
            'color': use_color,
            'background': bg,
        }
        if args.dither is not None:
            opts['dither'] = args.dither
        elif args.palette is not None:
            opts['dither'] = 'floyd-steinberg'
        if args.palette is not None:
            opts['palette'] = args.palette
        if args.threshold is not None:
            opts['threshold'] = args.threshold
        return to_block_grid(pic, **opts)

    if args.threshold is not None:
        pic = _threshold_pixels(pic, args.threshold)
    opts = {
        'columns': args.width,
        'rows': args.rows,
        'mode': mode,
        'color': use_color,
        'background': bg,
    }
    if args.dither is not None:
        opts['dither'] = args.dither
    elif args.palette is not None:
        opts['dither'] = 'floyd-steinberg'
    if args.palette is not None:
        opts['palette'] = args.palette
    if args.charset is not None:
        opts['charset'] = args.charset
    if args.contrast is not None:
        opts['contrast'] = args.contrast
    if args.brightness is not None:
        opts['brightness'] = args.brightness
    if args.gamma is not None:
        opts['gamma'] = args.gamma
    if previous is not None:
        opts['previous'] = previous
    return to_ascii_grid(pic, **opts)


def main(argv=None):
    raw_argv = list(sys.argv[1:] if argv is None else argv)
    if raw_argv and raw_argv[0] in SUBCOMMANDS and not os.path.isfile(raw_argv[0]):
        cmd = raw_argv[0]
        rest = raw_argv[1:]
        if cmd == 'bg':
            return _run_bg(rest)
        if cmd == 'dither':
            return _run_dither(rest)
        if cmd == 'diagram':
            return _run_diagram(rest)
        if cmd == 'cast':
            return _run_cast(rest)

    args = _parser().parse_args(raw_argv)
    if args.fix:
        try:
            text = _read_text_input(args.input)
        except (OSError, UnicodeDecodeError) as error:
            print(f'asciify-py: {error}', file=sys.stderr)
            return 1
        result = fix_diagram(text)
        try:
            _write_text(result.text, args.output)
        except OSError as error:
            print(f'asciify-py: {error}', file=sys.stderr)
            return 1
        print(f'{result.boxes} box{"" if result.boxes == 1 else "es"}, {result.changed} line{"" if result.changed == 1 else "s"} changed', file=sys.stderr)
        return 0

    if not args.input:
        _parser().print_usage(sys.stderr)
        return 2

    use_color = bool(args.color or args.color_256)
    mode = args.mode or args.block or args.mode_flag or 'shape'
    if args.palette is not None and resolve_headless_dither_palette(args.palette) is None:
        print(f'asciify-py: Unknown or invalid --palette {args.palette!r}', file=sys.stderr)
        return 1

    fmt = args.format or _infer_format(args.output) or ('ansi' if use_color else 'text')
    bg_hex = '#f7f6f2' if args.light else '#0b0b0c'

    try:
        if fmt == 'gif':
            src_frames = image_frames(args.input)
            grids = []
            delays_cs = []
            prev = None
            for fr in src_frames:
                g = _convert_frame_pixels(fr, args, mode, use_color, previous=prev)
                grids.append(g)
                delays_cs.append(max(2, int(round(fr.get('delay_ms', 100) / 10.0))))
                prev = g
            rasters = []
            rw = rh = 0
            for g in grids:
                rgba, rw, rh = rasterize_grid(g, font_size=args.font_size, background=bg_hex, color=use_color)
                rasters.append(rgba)
            _write_bytes(encode_gif(rasters, rw, rh, delay_cs=delays_cs, loop=(len(rasters) > 1)), args.output)
            return 0

        pixels = image_pixels(args.input)
        grid = _convert_frame_pixels(pixels, args, mode, use_color)
    except (ImportError, OSError, ValueError) as error:
        print(f'asciify-py: {error}', file=sys.stderr)
        return 1

    try:
        if fmt == 'png':
            rgba, rw, rh = rasterize_grid(grid, font_size=args.font_size, background=bg_hex, color=use_color)
            _write_bytes(encode_png(rgba, rw, rh), args.output)
        elif fmt == 'ansi':
            _write_text(grid_to_ansi(grid, color='256' if args.color_256 else None), args.output)
        elif fmt == 'json':
            _write_text(_grids_to_json([grid], [0]), args.output)
        elif fmt == 'svg':
            _write_text(grid_to_svg(grid), args.output)
        elif fmt == 'html':
            _write_text(grid_to_html(grid), args.output)
        else:
            _write_text(grid_to_text(grid), args.output)
    except OSError as error:
        print(f'asciify-py: {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
