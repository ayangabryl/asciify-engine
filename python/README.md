# asciify-engine for Python

Pictures to ASCII, braille and block characters, written out as text, ANSI, SVG or HTML. Also text diagrams that line up:
boxes, tables and trees, and `fix_diagram` for box drawings whose edges have drifted.

This is a pure-Python port of the headless converter and diagram tools in the
[asciify-engine](https://www.npmjs.com/package/asciify-engine) npm package. It gives the same characters and colours as the
JavaScript engine for the same pixels and options, and is tested against fixtures the engine writes. It needs Python 3.9 or
newer and has no dependencies. [Pillow](https://pypi.org/project/Pillow/) is optional and only used to read image files.

```sh
pip install asciify-engine            # pixels in, characters out
pip install "asciify-engine[image]"   # adds image_to_grid for files and PIL images
```

Try it at [asciify.org](https://asciify.org).

## Images

```python
from asciify_engine import image_to_grid, grid_to_text

grid = image_to_grid("photo.jpg", columns=80)
print(grid_to_text(grid))
```

The default `mode="shape"` picks, for each cell, the character whose strokes best match the picture inside it, so edges come
out as `/`, `|`, `_` and curves as `(` or `)`. `mode="tone"` picks by brightness alone along a ramp, the classic look:

```python
grid = image_to_grid("photo.jpg", columns=100, mode="tone", charset=" .:-=+*#%@")
grid = image_to_grid("logo.png", columns=60, background="light")   # dark characters, for a light page
```

Braille and block characters fit more detail into each cell: `braille` (2 × 4 dots a cell), `half` (▀ ▄), `quad` (▖ ▞ ▙) and
`sextant` (🬀, needs a recent terminal font):

```python
grid = image_to_grid("photo.jpg", columns=80, mode="braille")
```

With raw pixels, such as RGBA bytes from a camera, a canvas, numpy or Pillow, call the converters directly. `data` can be
bytes, a bytearray, a uint8 buffer or a list of 0–255 values, row by row; `channels` is 4 (RGBA, the default), 3 or 1:

```python
from asciify_engine import to_ascii_grid, to_block_grid

pixels = {"data": rgba_bytes, "width": 640, "height": 360}
grid = to_ascii_grid(pixels, columns=100)
blocks = to_block_grid(pixels, columns=80, mode="half", color=True)
```

`to_ascii_grid` options, with the engine's defaults: `columns=80`, `rows` (from the picture's aspect), `mode="shape"`,
`charset`, `background="dark"`, `levels="auto"`, `contrast=1`, `brightness=0`, `gamma=1`, `dither="diffuse"` (or
`"ordered"`, which stays steady from frame to frame, or `False`), `previous` (the grid of the previous frame, so unchanged
cells keep their character), `sharpness=1.6`, `color=False`, `cell_aspect=1.9306` and `glyphs` (a measured font table from
the JavaScript `measureGlyphs()`).

Both return an `AsciiGrid(columns, rows, lines, colors, background, cell_aspect, backgrounds, alpha)`.

## Writing a grid out

```python
from asciify_engine import grid_to_ansi, grid_to_html, grid_to_svg, grid_to_text, grids_to_animated_svg

grid = image_to_grid("photo.jpg", columns=80, color=True)
print(grid_to_ansi(grid))                     # 24-bit colour for a terminal; color="256" for older ones
svg = grid_to_svg(grid, title="A photo")      # a standalone SVG that keeps its proportions in any monospace font
html = grid_to_html(grid)                     # a <pre> with coloured spans
svg = grids_to_animated_svg(frames, fps=12)   # frames animated with CSS only, so it plays in a README
```

`grid_to_svg` draws block characters as exact shapes, so they tile without seams. For an uncoloured grid,
`dark={"ink": "#eee", "background": "#111"}` gives one file that suits a README in light or dark mode.

## Diagrams that line up

CJK characters and emoji take two columns, and combining marks take none. Boxes, tables and trees are measured in columns, so
their edges line up:

```python
from asciify_engine import box, table, tree

print(box(["🚀 Deploy", "小明 ok", "plain"], title="Steps"))
print(table([["Name", "Score"], ["小明", 90], ["Ann 🎉", 100]]))
print(tree(["src/a.py", "src/lib/b.py", "README.md"]))
```

```text
╭─ Steps ───╮
│ 🚀 Deploy │
│ 小明 ok   │
│ plain     │
╰───────────╯
┌────────┬───────┐
│ Name   │ Score │
├────────┼───────┤
│ 小明   │    90 │
│ Ann 🎉 │   100 │
└────────┴───────┘
├── src
│   ├── a.py
│   └── lib
│       └── b.py
└── README.md
```

`box` options: `border` (`rounded`, `single`, `double`, `heavy`, `ascii`, `none`), `padding`, `title`, `title_align`,
`align` and `width` (wraps the text). `table` options: `header`, `border` (as above, or `markdown` for a GitHub table),
`align`, `padding`, `rules` and `max_column_width`. `tree` takes a list of paths, a nested dict or
`{"name": ..., "children": [...]}`, with `style="ascii"` for `|--`. Use `text_width`, `pad_to` and `wrap` to measure and lay
out text yourself.

## Fixing a drawn diagram

A box-drawing diagram written by an AI model often has edges that drift: a row with an emoji in it is one column too wide,
or a right edge is a space short. `fix_diagram` finds each box and table, including nested boxes, boxes side by side and ASCII
`+--+` boxes, and moves the edges back into line. It never cuts text.

```python
from asciify_engine import fix_diagram

result = fix_diagram("┌──────────────┐\n│ 🚀 Deploy     │\n│ Done         │\n└──────────────┘")
print(result.text)       # every right edge in one column
result.changed, result.boxes   # (1, 1)
```

## Command line

```sh
asciify-py photo.jpg -w 80                 # shape mode, plain text
asciify-py photo.jpg -w 100 --tone -c " .:-=+*#%@"
asciify-py photo.jpg -w 80 --braille --color
asciify-py photo.jpg -w 80 --half --color --format svg > photo.svg
asciify-py --fix diagram.txt               # or pipe the diagram in: pbpaste | asciify-py --fix
```

`python -m asciify_engine` works the same way. The npm package has the full command, `asciify-engine`, with video, GIF and 3D
models.

## Matching the JavaScript engine

The JavaScript engine keeps its working buffers in `Float32Array`s. This port keeps them in `array('f')`, which rounds to
float32 on every store, and does its arithmetic in the same order, so the results match exactly. The tests compare more
than 1,800 cases against fixtures written by the engine itself: synthetic pictures and a photo through every mode and many
option combinations, the four writers, grapheme clusters, and the diagram tools. Grapheme clusters follow Unicode 17 as
Node's `Intl.Segmenter` does, whatever Unicode version your Python has, and column widths follow Unicode 17's East Asian
Width. CI runs the tests on Linux against fixtures freshly written by the engine at the same commit.

MIT licence.
