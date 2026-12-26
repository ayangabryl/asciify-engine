# Pure-Python Port (`pip install asciify-engine` v5.7.0)

Zero-dependency pure-Python port of `asciify-engine` (Python 3.9+), synced to **v5.7.0** with character-for-character parity against the JavaScript/TypeScript engine across shape-matching ASCII, Unicode 16.0 2×4 Octants, all **19** perceptual OKLab dither engines, pure-Python background frames, SVG dither patterns, PNG/GIF export, multi-layer `AsciiCanvas`, terminal `.cast`, CJK-safe diagrams/charts, and the `asciify-py` CLI.

## Install

```bash
# Core library (zero runtime dependencies, Python 3.9+)
pip install asciify-engine

# With Pillow image decoding + the `asciify-py` image CLI
pip install "asciify-engine[image]"
```

## 1. Pixels & Images → ASCII, Unicode 16.0 Octants, Braille & Kanji

```python
from asciify_engine import (
    grid_to_ansi,
    grid_to_html,
    grid_to_svg,
    image_pixels,
    image_to_grid,
    to_ascii_grid,
    to_block_grid,
    to_unicode_shape_grid,
)

# Decode any image via Pillow (requires asciify-engine[image])
pixels = image_pixels("photo.jpg")

# 1. Shape-matched ASCII (same 15-feature matcher as JS)
ascii_grid = to_ascii_grid(pixels, columns=100, mode="shape", color=True)
print(grid_to_ansi(ascii_grid))

# 2. Unicode 16.0 2×4 solid Block Octants (U+1CD00..U+1CDE5) with OKLab DP 2-color partitioning
octants = to_block_grid(pixels, cols=80, mode="octant", color=True)
svg = grid_to_svg(octants, background="#0b0c10", title="Octant render")

# 3. Other sub-cell modes: "braille", "half", "quad", "sextant", "octant"
braille = to_block_grid(pixels, cols=80, mode="braille", color=True)

# 4. 3×5 Unicode Kanji / Katakana shape matching
kanji = to_unicode_shape_grid(pixels, columns=60, preset="kanji", color=True)
html = grid_to_html(kanji, background="#0b0c10")
```

All **31** canonical `CHARACTER_SETS` are supported with case- and kebab-insensitive lookup via `resolve_charset()`.

## 2. 19-Engine Perceptual OKLab Dithering (`dither_pixels`)

Runs all **19** Studio dither algorithms (`floyd-steinberg`, `atkinson`, `stucki`, `sierra`, `sierra-lite`, `burkes`, `jarvis`, `riemersma`, `bayer2`, `bayer4`, `bayer8`, `bayer16`, `blue-noise` 128×128 toroidal tile, `noise`, `halftone`, `lines`, `vertical-lines`, `diagonal-lines`, `radial`) in perceptual OKLab with IEC linear-light γ 2.2 and serpentine scanning:

```python
from asciify_engine import DITHER_ALGORITHMS, PALETTES, SHADER_PALETTES, dither_pixels

dithered = dither_pixels(
    pixels,
    algorithm="atkinson",       # any of the 19 DITHER_ALGORITHMS
    palette="sky-cobalt",       # any of 21 PALETTES, 21 SHADER_PALETTES, 29 STUDIO_PALETTES, or ['#000', '#fff']
    color_space="oklab",        # 'oklab' | 'rgb' | 'luminance'
    linear=True,
    serpentine=True,
)
```

## 3. Pure-Python Backgrounds, Zero-WebGL SVG Dither Patterns & PNG/GIF Export

Render deterministic frames of Asciify backgrounds, tileable SVG/CSS dither patterns, or static/animated PNG and GIF files directly in Python with zero browser or WebGL:

```python
from asciify_engine import (
    dither_pattern_css,
    dither_pattern_svg,
    encode_gif,
    encode_png,
    rasterize_grid,
    render_background_frame,
)

# Deterministic background frame (all 25 presets, 11 finishes, 19 OKLab dithers)
png_bytes = render_background_frame(
    "shaderArcs",
    frame=12,
    fps=30,
    seed=42,
    width=640,
    height=360,
    finish="hybrid",
    palette="thermal-violet",
    dither_algorithm="atkinson",
    format="png",
)
with open("frame.png", "wb") as f:
    f.write(png_bytes)

# Zero-WebGL tileable SVG/CSS dither texture
svg_tile = dither_pattern_svg(kind="blue-noise", ink="#f4f3ef", paper="#08090c", density=0.3, scale=2)
css_props = dither_pattern_css(kind="bayer8", ink="#141413", paper="transparent", density=0.25)

# Rasterize any AsciiGrid to PNG or animated GIF
raster = rasterize_grid(octants, size=16, color=True)
with open("octant.png", "wb") as f:
    f.write(encode_png([raster], [0], False))
with open("octant.gif", "wb") as f:
    f.write(encode_gif([raster], [100], True))
```

## 4. Multi-Layer `AsciiCanvas` & `AsciiTimeline`

Bit-identical JSON serialization (`version: 1`) shared with JavaScript `asciify-engine/canvas`:

```python
from asciify_engine import (
    create_ascii_canvas,
    create_ascii_timeline,
    deserialize_ascii_canvas,
    diff_ascii_grids,
)

canvas = create_ascii_canvas(48, 14)
canvas.draw_rect(0, 0, 48, 14, border="rounded", title="ASCIIFY 5.7", fg="#38bdf8")
canvas.draw_line(2, 6, 45, 6, box_style="single", fg="#94a3b8")
canvas.draw_line(24, 2, 24, 11, box_style="single", fg="#94a3b8")  # auto-joins to ┼
canvas.draw_text(4, 3, "Hello 世界 🚀", fg="#f8fafc")
canvas.checkpoint()  # undo() / redo()

overlay = canvas.add_layer(name="accent", opacity=0.9, blend_mode="brighten")
canvas.set_active_layer(overlay.id)
canvas.draw_ellipse(36, 9, 6, 2, char="·", fg="#f472b6")

print(canvas.to_ansi())
svg = canvas.to_svg(background="#0b0c10")
restored = deserialize_ascii_canvas(canvas.serialize())

timeline = create_ascii_timeline(canvas, fps=12)
timeline.duplicate_frame()
anim_svg = timeline.to_animated_svg(background="#0b0c10")
```

## 5. Diagrams, Charts & Terminal `.cast`

CJK- and emoji-aware terminal layout primitives plus inline sparklines, Braille line charts, bar charts, and Asciinema `.cast` export:

```python
from asciify_engine import (
    bar_chart,
    box,
    braille_chart,
    fix_diagram,
    sparkline,
    table,
    tree,
)

print(box(["🚀 Deploy", "小明 ok"], title="Release 5.7"))
print(table([["Engine", "1080p ms"], ["asciify-engine", 4.31], ["aalib.js", 18.2]], border="rounded"))
print(tree(["src/app.py", "src/render/dither.py", "pyproject.toml"]))
print(fix_diagram("┌────────┐\n│ 🚀 Ship │\n└────────┘").text)

# Data visualization in text
print(sparkline([12, 18, 25, 42, 37, 64, 88]))
print(braille_chart([12, 18, 25, 42, 37, 64, 88], width=32, height=8))
print(bar_chart([("CPU", 4.3), ("GPU", 0.2), ("Canvas", 0.08)], width=24))
```

Terminal `.cast` recordings (Asciinema v2) and DEC Mode 2026 synchronized output are available in `asciify_engine.terminal` for converting `.cast` sessions directly to SVG or animated GIF.

## 6. `asciify-py` CLI

```bash
asciify-py photo.jpg -w 80 --mode octant --color
asciify-py photo.jpg --dither atkinson --palette sky-cobalt -o dithered.svg
asciify-py --fix diagram.txt -o diagram.txt
```

## Related Guides

- JavaScript / TypeScript headless parity: [headless.md](headless.md)
- Multi-layer ASCII editor schema: [canvas.md](canvas.md)
- 19 OKLab dither engines: [dither.md](dither.md)
- Diagrams & LLM box repair: [diagram.md](diagram.md)
