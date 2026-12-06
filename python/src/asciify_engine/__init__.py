"""asciify-engine for Python: a pure-Python port of the asciify-engine npm package's headless converter (pixels to ASCII,
braille and block characters; text, ANSI, SVG and HTML writers) and its diagram tools (boxes, tables and trees that line
up, and fix_diagram). The same pixels and options give the same characters and colours as the JavaScript engine."""
from .diagram import BORDERS, FixResult, box, fix_diagram, grapheme_width, graphemes, pad_to, table, text_width, tree, wrap
from .headless import (ASCII_SYMBOLS, AsciiGrid, glyph_ink, grid_to_ansi, grid_to_html, grid_to_svg, grid_to_text, grids_to_animated_svg,
                       image_pixels, image_to_grid, to_ascii_grid, to_block_grid)

__version__ = '4.41.0'

__all__ = ['ASCII_SYMBOLS', 'AsciiGrid', 'BORDERS', 'FixResult', 'box', 'fix_diagram', 'glyph_ink', 'grapheme_width', 'graphemes', 'grid_to_ansi',
           'grid_to_html', 'grid_to_svg', 'grid_to_text', 'grids_to_animated_svg', 'image_pixels', 'image_to_grid', 'pad_to', 'table', 'text_width',
           'to_ascii_grid', 'to_block_grid', 'tree', 'wrap']
