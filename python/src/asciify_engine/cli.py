"""asciify-py: an image to ASCII, braille or block text, or a box-drawing diagram lined up.

    asciify-py photo.jpg -w 80 [--tone] [--braille|--half|--quad|--sextant] [--color] [--light] [-c CHARSET]
    asciify-py --fix diagram.txt        (or the diagram on standard input)
"""
import argparse
import sys

from . import __version__
from .diagram import fix_diagram
from .headless import grid_to_ansi, grid_to_html, grid_to_svg, grid_to_text, image_to_grid

BLOCK_MODES = ('braille', 'half', 'quad', 'sextant')


def _parser():
    p = argparse.ArgumentParser(prog='asciify-py', description='An image to ASCII, braille or block text; or a box-drawing diagram lined up.')
    p.add_argument('input', nargs='?', help="an image file (needs Pillow: pip install 'asciify-engine[image]'), or with --fix a diagram file; '-' or none reads stdin for --fix")
    p.add_argument('-w', '--width', type=int, default=80, help='characters across (default 80)')
    p.add_argument('-r', '--rows', type=int, help='rows (default from the picture and the cell aspect)')
    p.add_argument('--tone', action='store_true', help='pick characters by brightness alone, the classic ramp')
    blocks = p.add_mutually_exclusive_group()
    for mode in BLOCK_MODES:
        blocks.add_argument(f'--{mode}', dest='block', action='store_const', const=mode, help=f'{mode} characters')
    p.add_argument('--color', action='store_true', help='keep the colours (ANSI by default)')
    p.add_argument('--light', action='store_true', help='for a light background: dark characters')
    p.add_argument('-c', '--charset', help='the characters to use')
    p.add_argument('-f', '--format', choices=('text', 'ansi', 'svg', 'html'), help='what to print (default text, or ansi with --color)')
    p.add_argument('--fix', action='store_true', help='line up a box-drawing diagram instead')
    p.add_argument('--version', action='version', version=f'asciify-py {__version__}')
    return p


def main(argv=None):
    args = _parser().parse_args(argv)
    if args.fix:
        if args.input and args.input != '-':
            with open(args.input, encoding='utf-8') as f:
                text = f.read()
        else:
            text = sys.stdin.read()
        result = fix_diagram(text)
        sys.stdout.write(result.text)
        if not result.text.endswith('\n'):
            sys.stdout.write('\n')
        print(f'{result.boxes} box{"" if result.boxes == 1 else "es"}, {result.changed} line{"" if result.changed == 1 else "s"} changed', file=sys.stderr)
        return 0
    if not args.input:
        _parser().print_usage(sys.stderr)
        return 2
    options = {'columns': args.width, 'rows': args.rows, 'color': args.color, 'background': 'light' if args.light else 'dark'}
    if args.block:
        options['mode'] = args.block
    else:
        options.update(mode='tone' if args.tone else 'shape', charset=args.charset)
    try:
        grid = image_to_grid(args.input, **options)
    except ImportError as error:
        print(error, file=sys.stderr)
        return 1
    fmt = args.format or ('ansi' if args.color else 'text')
    write = {'text': grid_to_text, 'ansi': grid_to_ansi, 'svg': grid_to_svg, 'html': grid_to_html}[fmt]
    print(write(grid))
    return 0


if __name__ == '__main__':
    sys.exit(main())
