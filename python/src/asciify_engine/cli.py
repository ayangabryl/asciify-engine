"""asciify-py: an image to ASCII, braille, Unicode 16.0 octants or block text, or a box-drawing diagram lined up.

    asciify-py photo.jpg -w 80 [--mode shape|tone|braille|half|quad|sextant|octant] [--dither ALG] [--palette PAL] [--color]
    asciify-py --fix diagram.txt        (or the diagram on standard input)
"""
import argparse
import sys

from . import __version__
from .diagram import fix_diagram
from .headless import (
    DITHER_ALIASES,
    STUDIO_DITHER_SET,
    grid_to_ansi,
    grid_to_html,
    grid_to_svg,
    grid_to_text,
    image_to_grid,
)
from .headless.grid import resolve_headless_dither_palette

BLOCK_MODES = ('braille', 'half', 'quad', 'sextant', 'octant')
ALL_MODES = ('shape', 'tone', *BLOCK_MODES)
VALID_DITHERS = frozenset({'diffuse', 'ordered', 'none', 'false', *STUDIO_DITHER_SET, *DITHER_ALIASES})


def _parse_dither(raw):
    if raw is None:
        return None
    low = raw.strip().lower()
    if low not in VALID_DITHERS:
        valid = ', '.join(sorted({'diffuse', 'ordered', 'none', *STUDIO_DITHER_SET}))
        raise argparse.ArgumentTypeError(f'Unknown --dither {raw!r}; choose from: {valid}')
    if low in ('none', 'false'):
        return False
    return low


def _parser():
    p = argparse.ArgumentParser(
        prog='asciify-py',
        description='An image to ASCII, braille, Unicode 16.0 octants or block text; or a box-drawing diagram lined up.',
    )
    p.add_argument('input', nargs='?', help="an image file (needs Pillow: pip install 'asciify-engine[image]'), or with --fix a diagram file; '-' or none reads stdin for --fix")
    p.add_argument('-w', '--width', '--columns', '--cols', dest='width', type=int, default=80, help='characters across (default 80)')
    p.add_argument('-r', '--rows', type=int, help='rows (default from the picture and the cell aspect)')
    p.add_argument('-m', '--mode', choices=ALL_MODES, default=None, help='rendering mode (shape, tone, braille, half, quad, sextant, octant)')
    p.add_argument('--shape', dest='mode_flag', action='store_const', const='shape', help='stroke-matched ASCII characters (default)')
    p.add_argument('--tone', dest='mode_flag', action='store_const', const='tone', help='pick characters by brightness alone, the classic ramp')
    blocks = p.add_mutually_exclusive_group()
    for mode in BLOCK_MODES:
        blocks.add_argument(f'--{mode}', dest='block', action='store_const', const=mode, help=f'{mode} characters')
    p.add_argument('--dither', type=_parse_dither, default=None, help='dither mode: diffuse, ordered, none, or any of the 19 OKLab dither engines (e.g. floyd-steinberg, atkinson, bayer8, blue-noise, riemersma)')
    p.add_argument('--palette', help='palette name (e.g. dracula, sky-cobalt, pico8, nord, risograph), single #hex, or comma-separated hex colors (#000,#fff) for OKLab dithering (defaults --dither to floyd-steinberg when omitted)')
    p.add_argument('--color', action='store_true', help='keep the colours (ANSI truecolor by default)')
    p.add_argument('--256', dest='color_256', action='store_true', help='use OKLab-matched 256-colour ANSI output (implies --color)')
    p.add_argument('--light', action='store_true', help='for a light background: dark characters')
    p.add_argument('-c', '--charset', help='character set name (31 built-ins like kanji, dots, blocks, photo) or custom ramp')
    p.add_argument('-f', '--format', choices=('text', 'ansi', 'svg', 'html'), help='what to print (default text, or ansi with --color)')
    p.add_argument('--fix', action='store_true', help='line up a box-drawing diagram instead')
    p.add_argument('--version', action='version', version=f'asciify-py {__version__}')
    return p


def main(argv=None):
    args = _parser().parse_args(argv)
    if args.fix:
        try:
            if args.input and args.input != '-':
                with open(args.input, encoding='utf-8') as f:
                    text = f.read()
            else:
                text = sys.stdin.read()
        except (OSError, UnicodeDecodeError) as error:
            print(f'asciify-py: {error}', file=sys.stderr)
            return 1
        result = fix_diagram(text)
        sys.stdout.write(result.text)
        if not result.text.endswith('\n'):
            sys.stdout.write('\n')
        print(f'{result.boxes} box{"" if result.boxes == 1 else "es"}, {result.changed} line{"" if result.changed == 1 else "s"} changed', file=sys.stderr)
        return 0
    if not args.input:
        _parser().print_usage(sys.stderr)
        return 2
    use_color = bool(args.color or args.color_256)
    mode = args.mode or args.block or args.mode_flag or 'shape'
    options = {
        'columns': args.width,
        'rows': args.rows,
        'color': use_color,
        'background': 'light' if args.light else 'dark',
        'mode': mode,
    }
    if args.dither is not None:
        options['dither'] = args.dither
    elif args.palette is not None:
        options['dither'] = 'floyd-steinberg'
    if args.palette is not None:
        if resolve_headless_dither_palette(args.palette) is None:
            print(f'asciify-py: Unknown or invalid --palette {args.palette!r}', file=sys.stderr)
            return 1
        options['palette'] = args.palette
    if mode not in BLOCK_MODES and args.charset is not None:
        options['charset'] = args.charset
    try:
        grid = image_to_grid(args.input, **options)
    except (ImportError, OSError, ValueError) as error:
        print(f'asciify-py: {error}', file=sys.stderr)
        return 1
    fmt = args.format or ('ansi' if use_color else 'text')
    if fmt == 'ansi':
        print(grid_to_ansi(grid, color='256' if args.color_256 else None))
    else:
        write = {'text': grid_to_text, 'svg': grid_to_svg, 'html': grid_to_html}[fmt]
        print(write(grid))
    return 0


if __name__ == '__main__':
    sys.exit(main())
