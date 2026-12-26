# asciify-engine for Python

Pictures to ASCII, braille, Unicode 16.0 octants and block characters, 19-engine perceptual OKLab dithering, a multi-layer
`AsciiCanvas` editor, 3×5 shape-matched Japanese Kanji & Katakana, written out as text, ANSI (truecolor or OKLab xterm-256),
vectorized SVG or HTML. Also text diagrams that line up: boxes, tables and trees, and `fix_diagram` for box drawings whose
edges have drifted.

This is a pure-Python port of the headless converter, OKLab ditherer, `AsciiCanvas` and diagram tools in the
[asciify-engine](https://www.npmjs.com/package/asciify-engine) npm package (`v5.5.0`). It gives the same characters and
colours as the JavaScript engine for the same pixels and options, and is tested against fixtures written by the engine itself.
It needs Python 3.9 or newer and has zero runtime dependencies. [Pillow](https://pypi.org/project/Pillow/) is optional and
only used to read image files.

```sh
pip install asciify-engine            # pixels in, characters out
pip install "asciify-engine[image]"   # adds image_to_grid for files and PIL images
```

Try it at [asciify.org](https://asciify.org).

## Images & Character Sets

```python
from asciify_engine import CHARACTER_SETS, image_to_grid, grid_to_text, resolve_charset

grid = image_to_grid("photo.jpg", cols=80)
print(grid_to_text(grid))

# All 31 built-in character sets (standard, dots, dotsSolid, blocks, braille, kanji, katakana, box, photo, ...)
grid = image_to_grid("photo.jpg", cols=100, charset="dots")
grid = image_to_grid("photo.jpg", cols=60, charset="kanji")  # auto-sets square cell_aspect=1
```

The default `mode="shape"` uses v5 GPU-calibrated stroke matching with directional gradient alignment, 8×8 Bayer ordered
dithering (`dither="ordered"`), and edge-aware error diffusion so edges read as `/`, `|`, `_` and curves as `(` or `)`.
When `charset="kanji"` or `"katakana"` in shape mode, `to_ascii_grid` automatically delegates to measured 3×5 Unicode stroke
matching (`to_unicode_shape_grid`). `mode="tone"` picks by brightness alone along any of the 31 named `CHARACTER_SETS` or
a custom ramp.

For high-resolution 3×5 stroke-matched Japanese Kanji or Katakana, use `to_unicode_shape_grid`:

```python
from asciify_engine import image_pixels, to_unicode_shape_grid, grid_to_text

grid = to_unicode_shape_grid(image_pixels("photo.jpg"), cols=56, preset="kanji", color=True)
print(grid_to_text(grid))
```

## Sub-cell Blocks & Unicode 16.0 Octants

Sub-cell modes pack multiple pixels into each character cell: `braille` (2×4 dots), `half` (1×2 `▀ ▄`), `quad` (2×2 `▖ ▞ ▙`),
`sextant` (2×3 `🬀`), and Unicode 16.0 `octant` (2×4 solid blocks `U+1CD00..U+1CDE5` with globally optimal OKLab DP 2-colour
partitioning, 8×8 Bayer ordered dithering, and serpentine Floyd–Steinberg):

```python
from asciify_engine import to_block_grid, grid_to_ansi, grid_to_svg

blocks = to_block_grid(pixels, cols=80, mode="octant", color=True)
print(grid_to_ansi(blocks))
svg = grid_to_svg(blocks)  # exact vector <path> geometry for octants, blocks, braille & box-drawing
```

## 19-Engine Perceptual OKLab Dithering

`dither_pixels()` ports all 19 Studio dither engines (`DITHER_ALGORITHMS`: `floyd-steinberg`, `atkinson`, `stucki`, `sierra`,
`sierra-lite`, `burkes`, `jarvis`, `bayer2`, `bayer4`, `bayer8`, `bayer16`, `blue-noise`, `riemersma`, `halftone`, `lines`,
`vertical-lines`, `diagonal-lines`, `radial`, `noise`) with linear-light OKLab matching, canonical `PALETTES` (21 curated
palettes), `SHADER_PALETTES` (21 5-stop procedural palettes including `sky-cobalt`, `thermal-violet`, and WCAG AAA sets),
`STUDIO_PALETTES`, single `#hex` 5-stop expansion, or custom hex lists:

```python
from asciify_engine import PALETTES, dither_pixels, to_ascii_grid

dithered = dither_pixels(pixels, algorithm="atkinson", palette="dracula", color_space="oklab")
# Or pass any OKLab dither algorithm directly into to_ascii_grid / to_block_grid:
grid = to_ascii_grid(pixels, cols=80, dither="blue-noise", palette=["#0b0b0a", "#ff6a3d", "#f4f3ef"], color=True)
```

## Multi-Layer `AsciiCanvas` & Timelines

Build editable terminal UIs, sprites, banners and animated flipbooks with `create_ascii_canvas` and `create_ascii_timeline`:

```python
from asciify_engine import create_ascii_canvas, diff_ascii_grids

canvas = create_ascii_canvas(28, 10)
canvas.draw_rect(0, 0, 28, 10, border="rounded", title="ASCIIFY", fg="#d4ff00")
canvas.draw_line(2, 5, 25, 5, box_style="single", fg="#ffffff")
canvas.draw_line(14, 2, 14, 8, box_style="single", fg="#ffffff")  # auto-merges junction to ┼
canvas.checkpoint()
canvas.draw_text(4, 2, "Hello 世界", fg="#80e0ff")
print(canvas.to_ansi())
```

Supports multi-layer compositing (visibility, lock, opacity, offsets, blend modes, `merge_down`, `flatten`), Bresenham lines
with smart box-drawing junction merging, rects, ellipses, wrapped grapheme-aware text, `flood_fill`, `blit`, `copy_region` /
`paste_region`, transforms (`flip_horizontal`, `flip_vertical`, `rotate90`, `shift`, `resize`, `crop`), `undo` / `redo`,
`diff_ascii_grids`, JSON `serialize` / `deserialize_ascii_canvas`, and `to_grid` / `to_text` / `to_ansi` / `to_svg` / `to_html`.

## Writing a Grid Out

```python
from asciify_engine import grid_to_ansi, grid_to_html, grid_to_svg, grid_to_text, grids_to_animated_svg

print(grid_to_ansi(grid))                     # 24-bit truecolor; color="256" uses OKLab-matched xterm-256
svg = grid_to_svg(grid, title="A photo")      # vectorizes blocks, octants, braille dots & box-drawing strokes
html = grid_to_html(grid)                     # <pre> with coloured spans
anim = grids_to_animated_svg(frames, fps=12)  # CSS-only animated SVG
```

## Diagrams That Line Up

CJK characters and emoji take two columns, and combining marks take none. Boxes, tables, trees and `fix_diagram` measure
display columns via Unicode 17 grapheme segmentation and East Asian Width:

```python
from asciify_engine import box, fix_diagram, table, tree

print(box(["🚀 Deploy", "小明 ok", "plain"], title="Steps"))
print(table([["Name", "Score"], ["小明", 90], ["Ann 🎉", 100]]))
print(tree(["src/a.py", "src/lib/b.py", "README.md"]))
fixed = fix_diagram("┌──────────────┐\n│ 🚀 Deploy     │\n│ Done         │\n└──────────────┘")
```

## Command Line

```sh
asciify-py photo.jpg --cols 80                          # shape mode, plain text
asciify-py photo.jpg --cols 80 --mode octant --color    # Unicode 16.0 octants in 24-bit colour
asciify-py photo.jpg --cols 80 --dither atkinson --palette dracula --color
asciify-py photo.jpg --cols 80 --braille --color --format svg > photo.svg
asciify-py --fix diagram.txt                            # or pipe stdin: pbpaste | asciify-py --fix
```

`python -m asciify_engine` works the same way.

## Matching the JavaScript Engine

The JavaScript engine keeps its working buffers in `Float32Array`s. This port keeps them in `array('f')`, which rounds to
float32 on every store, and executes arithmetic in the exact same order, verified character-for-character and byte-for-byte
against fixtures generated by the TypeScript engine at the same commit.

MIT licence.
