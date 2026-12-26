# The command line (4.33)

`asciify-engine` is also a command: pictures, animations, video and 3D models to ASCII, in the terminal or as SVG, HTML, text,
ANSI and JSON, or as a PNG, GIF or MP4 to post anywhere. It needs only Node 18 or later; images are decoded by the engine's own decoders, with no native modules. To
convert something a person attached or linked, follow [convert-attachments.md](convert-attachments.md).

```bash
npx asciify-engine photo.jpg                       # fits the terminal, in colour where the terminal has it
npx asciify-engine photo.jpg --half --color        # two true-colour pixels a character (or --quad, --sextant, --octant)
npx asciify-engine photo.jpg --braille             # 2 × 4 dots a character
npx asciify-engine photo.jpg --octant --color      # Unicode 16.0 2 × 4 solid block octants
npx asciify-engine photo.jpg --dither atkinson -o photo-dither.png   # 19-engine OKLab perceptual dithering
npx asciify-engine bg shaderArcs --fps 30 --frames 30 --width 640 --height 360 --seed 42 --finish hybrid -o bg.mp4  # deterministic generative video
npx asciify-engine logo.png --light -o logo.svg --title "Our logo"   # a vector file for a README or Figma
npx asciify-engine loop.gif -o loop.svg            # an animated SVG, CSS only, plays as an <img> on GitHub
npx asciify-engine photo.jpg --half -o photo.png   # a picture of the art, to post anywhere (or .gif, .mp4)
npx asciify-engine *.jpg -o 'ascii/{name}.svg'     # several files in one run
npx asciify-engine clip.mp4 -w 120                 # plays in the terminal (needs ffmpeg)
npx asciify-engine helmet.glb                      # turn a 3D model with the mouse
npx asciify-engine bunny.ply --spin -o bunny.svg   # a full turn as an animated SVG
npx asciify-engine torus                           # the classic spinning donut; also knot, sphere, cube, icosahedron
npx asciify-engine --text "Hello" --font Slant     # a banner in a figlet font
npx asciify-engine logo.png --relief --tone -c standard --ink '#1d4d2b,#3ccf7e,#e8ffd9' -o splash.mjs   # a splash for your own CLI
npx asciify-engine --skill                         # this skill, with absolute links, matching the installed version
curl -s https://example.com/cat.png | npx asciify-engine - --braille
```

Run on its own in a terminal (4.36), the command draws the Asciify mark, says what it does and lists commands to start with;
`--help` sets every option in columns fitted to the terminal (80 columns in a pipe). In a pipe nothing changes: plain text,
no escape codes, messages and errors on stderr (`asciify-engine: …`), and an unknown flag names the one it was probably
meant to be (`Did you mean --braille?`).

`npx asciify-engine` runs the project's own copy where it depends on asciify-engine 4.33 or later; elsewhere use
`npx -y asciify-engine@latest`. Releases before 4.33.0 have no command (`could not determine executable to run`).

## Inputs

- **Images:** PNG and APNG, JPEG (baseline and progressive, EXIF orientation applied), GIF (animated), BMP, PNM and QOI, with
  no dependencies. WebP (animated too), AVIF, TIFF and SVG are read through `sharp`; with npx, add it to the same run:
  `npx -y -p asciify-engine@latest -p sharp asciify-engine photo.webp` (in a project, install `sharp` beside asciify-engine).
  Without sharp the command falls back to ffmpeg, which reads AVIF, WebP and TIFF too. HEIC: convert it to JPEG first (`sips`
  on macOS, `heif-convert` on Linux).
- **Video:** anything ffmpeg plays (MP4, WebM, MOV, MKV …), from a file, a URL or a pipe. `--start` picks where it starts,
  `--frame` one frame. `--webcam` reads the camera through ffmpeg (macOS and Linux).
- **3D models:** glTF/GLB (with external buffers and textures; Draco and meshopt compression are not read), OBJ (with MTL),
  STL, PLY (meshes, point clouds, Gaussian splats). Keep a model's files together (its .bin, .mtl and textures beside it).
- **Other:** a URL, `-` for standard input, or a built-in shape: `torus` (or `donut`), `knot`, `sphere`, `cube`,
  `icosahedron`. Several inputs in one run each get their own file (`-o 'ascii/{name}.svg'` or a folder, `-o ascii/`), or
  print one after another under their names; a file that fails is reported and the rest carry on.

## Where it writes

- **A terminal:** ANSI colour, fitted to the window. Animations, video and models play full-screen on the alternate screen,
  drawn in place, and put the terminal back on exit: space pauses and `q` quits; a model turns with a mouse drag or the arrow
  keys, zooms with `+`/`-` or the wheel, and `r` resets the view.
- **A pipe** (and an agent's shell that is not a terminal): plain text with no escape codes, 80 columns; an animation's first
  frame (with a note on stderr) and a model's still view.
- **A file** (`-o`): the format from the extension, `.txt`, `.ans`, `.svg`, `.html` or `.json`, a module for another command
  (`.mjs`, `.js`, `.cjs`, `.ts`; see below), or a picture of the art:
  `.png` (an animated PNG when it moves), `.gif`, `.mp4` or `.webm` (through ffmpeg). Any other extension is refused unless
  `-f` names the format. Files are 100 columns by default, and an animation, a video or a model's turn writes every frame: SVG
  and HTML as one animated SVG played by CSS (it loops or plays once, and holds the first frame under
  `prefers-reduced-motion`), JSON as `{ columns, rows, background, cellAspect, frames: [{ lines, delay, colors?,
  backgrounds? }] }`.
- **A picture** (`.png`, `.gif`, `.mp4`, `.webm`): the characters drawn in DejaVu Sans Mono's shapes, blocks and braille as
  exact shapes, in the picture's colours (or one ink) over a ground: black, white with `--light`, any colour with
  `--background`, or `--background transparent` for PNG and GIF. Cells are `--font-size` pixels high (20) and half as wide.

Naming a format (`-f text`, `-f ansi`) prints once and exits, even in a terminal: only a plain run there plays animations
and opens the 3D viewer.

In a terminal that does not set `COLORFGBG`, the command asks the terminal for its background (4.36) and draws dark
characters on a light one, as `--light` would; `--light` and `--dark` still decide.

## A splash for your own CLI (4.36)

`-o splash.mjs` (or `.js`, `.cjs` for CommonJS, `.ts` or `-f module`) writes the art as a module with no dependencies,
for another command line to show when it starts:

```bash
npx asciify-engine logo.png --relief --tone -c standard --ink '#1d4d2b,#3ccf7e,#e8ffd9' -o src/splash.mjs
```

```js
import { print, reveal } from './splash.mjs';

await reveal();   // draws it in place, character by character; plays its frames if it moves
print();          // or writes it once
```

- `print(stream = process.stdout)` writes 24-bit colour, 256 colours or plain text, from `NO_COLOR`, `FORCE_COLOR`,
  `COLORTERM` and whether the stream is a terminal, and returns false without writing when the terminal is narrower than
  the art. `splash(stream)` returns that text instead, and `colorsOf(stream)` the colours it would use (24, 8 or 0).
- `reveal(stream, { duration = 600, loops = 1 })` sweeps a still in from the left, each character flickering through the
  ramp before it lands, or plays an animation's frames `loops` times. It hides the cursor while it draws and shows it
  again, and prints instead when the output is not a terminal or the terminal is too small.
- `art` is the data: `{ columns, rows, frames: [{ lines, ink, ground, delay }] }`, colours as hex per cell.
- The art is 48 columns by default (`-w` to change it), with empty rows above and below trimmed. A GIF, a video or a
  turning model (`--spin`) writes every frame. The first comment in the file is the command that made it.

Logos are usually one flat colour, so they come out as one character in one colour. `--relief` lights flat art from its
own shape, as the Asciify mark is drawn in the splash: bright beside its cut-outs (the holes in an O, the triangle in a play
button), falling to a quiet tone at its outer edge, with a little light from the top left. In `--tone` mode the
characters then follow that light, and an `--ink` ramp colours them by it. The art is found from transparency, or from
the colour around the picture's border.

## Generative backgrounds (`bg`) and procedural compression (`compress`) (5.3+)

Render any of the **25 curated backgrounds** (`shaderArcs`, `shaderThermal`, `shaderPrism`, `shaderRibbon`, `shaderTopo`, `shaderZine`, `shaderGrain`, `halo`, `swell`, `drift`, `caustics`, `contour`, `mesh`, `constellation`, `cascade`, `topographic`, `ribbon`, `zine`, `interference`, `wordField`, `fluid`, `ripple`, `estuary`, `capillary`, `shockwave`) deterministically in pure Node — zero browser or WebGL needed:

```bash
npx asciify-engine bg shaderArcs --fps 30 --frames 30 --width 640 --height 360 --seed 42 --finish hybrid -o bg.mp4
npx asciify-engine bg shaderPrism --fps 24 --frames 12 --width 480 --height 270 --seed 7 -o 'frames/frame-%04d.png'
npx asciify-engine bg shaderTopo --time 2.5 --seed 12 --palette thermal-violet --dither atkinson -o still.png
npx asciify-engine bg shaderRibbon --fps 30 --frames 15 --width 320 --height 180 -f raw-rgba | ffmpeg -f rawvideo -pix_fmt rgba -s 320x180 -r 30 -i - -c:v libx264 -pix_fmt yuv420p out.mp4
```

- Output formats for `bg`: `.mp4`, `.webm`, `.gif`, `.png` (still or APNG), numbered PNG sequences (`frames/frame-%04d.png`), `.svg` (still or animated), `.html`, `.txt`, `.ans`, `.json`, or `-f raw-rgba` streamed to stdout for FFmpeg pipes.
- `bg` dimensions & timing: pixel formats support up to **8192×8192** (`--width` / `--height`), text/grid formats accept `bg --cols <n>` and `--rows <n>`, and `bg --speed <n>` scales background animation speed (0–5). See [video-frameworks.md](video-frameworks.md) for Remotion, Hyperframes, and 1080p/4K/8K workflows.
- `asciify-engine compress <video-or-gif>` compiles a short video or GIF into a compact zero-bandwidth APF1 procedural hero payload (`mountProceduralHero` from `asciify-engine/backgrounds`).

```bash
npx asciify-engine compress loop.gif -o hero.apf.json
```

## Options

| Option | What it does |
| --- | --- |
| `-o, --output <file>` | Write to a file; `.txt`, `.ans`, `.svg`, `.html`, `.json`, `.png`, `.gif`, `.mp4`, `.webm` or a module (`.mjs`, `.js`, `.cjs`, `.ts`) pick the format. With several inputs, put `{name}` in it or name a folder; with `bg`, printf patterns such as `frames/frame-%04d.png` write numbered PNG sequences. |
| `-f, --format <name>` | `text`, `ansi`, `svg`, `html`, `json`, `png`, `gif`, `mp4`, `webm`, `module`, or `raw-rgba` (packed RGBA frames to stdout for FFmpeg pipes). Default: ANSI in a terminal, plain text in a pipe. A named format prints once and exits. |
| `-w, --width <n>`, `-H, --height <n>` | Characters across and down, 1 to 2000 (also `--columns`, `--rows`), or output pixel dimensions for `bg` (up to **8192 px** per side; for `bg` text/grid outputs, also `bg --cols <n>` and `--rows <n>`). Default: fit the terminal; 80 columns in a pipe, 100 in SVG, HTML and JSON. Give one and the other follows the picture's shape. |
| `--cell-aspect <n>` | Height over width of a character where the text is shown. Default 2, a terminal (1.93 for shape and tone in SVG, HTML and JSON, which are drawn at line-height 1). About 2.4 for a code block in a chat window or on a web page. *(Note: inverse of GPU `GlyphField` `cellAspect`, which is width over height.)* |
| `-m, --mode <mode>` | `shape` (default: characters that follow edges), `tone` (a brightness ramp), `braille`, `half`, `quad`, `sextant`, or `octant` (Unicode 16.0 2 × 4 solid blocks, 8 pixels a character). Shorthands: `--shape`, `--tone`, `--braille`, `--half`, `--quad`, `--sextant`, `--octant`. |
| `-c, --charset <chars>` | The characters to use: in shape mode any subset of printable ASCII, in tone mode a ramp from empty to dense. Block modes draw their own. Any of the **31 canonical `CHARACTER_SETS`** by name (case/kebab-insensitive): `standard` (` .:-=+*#%@`), `detailed`, `letters`, `technical`, `minimal`, `asciify`, `blocks`, `braille`, `fish`, `kanji`, `bars`, `quadrants`, `katakana`, `matrix`, `dots`, `dotsSolid`, `geometric`, `math`, `stars`, `circuit`, `numbers`, `binary`, `bourke` (70 levels), `terminal`, `lines`, `cross`, `diagonal`, `diamond`, `mixed`, `box`, `photo`. |
| `--relief` | Lights flat art (a logo, an icon) from its own shape, so `--tone` and an `--ink` ramp have light to follow (4.36). See above. |
| `--color`, `--no-color` | Colour from the picture (also `--colour`, `--no-colour`, `--mono`). Default: on in a colour terminal and in SVG, HTML, JSON and `.ans` files. Honours `NO_COLOR` and `FORCE_COLOR`. |
| `--256`, `--truecolor` | 256-colour ANSI instead of 24-bit, or 24-bit whatever the terminal reports. |
| `--light`, `--dark` | Dark characters on a light ground, or light on dark (the default; in a terminal, read from `COLORFGBG` where it is set). |
| `--dither <kind>` | Character-grid dithering: `diffuse` (stills), `ordered` (animations: calm from frame to frame), or `none`. Also accepts all **19 Studio OKLab dither engines** (`floyd-steinberg`, `atkinson`, `riemersma`, `blue-noise` 128×128, `bayer2`, `bayer4`, `bayer8`, `bayer16`, `stucki`, `sierra`, `sierra-lite`, `burkes`, `jarvis`, `halftone`, `lines`, `vertical-lines`, `diagonal-lines`, `radial`, `noise`) for raster image & `bg` outputs ([dither.md](dither.md)). |
| `--palette <name\|#hex>` | Unified OKLab palette for both image `--dither` and `bg` outputs: any of the **21** canonical `PALETTES` (`paper`, `obsidian`, `gelatin`, `cyanotype`, `risograph`, `vermilion`, `amber`, `sepia`, `asciify`, `solar`, `acid`, `cobalt`, `phosphor`, `cyberpunk`, `pastel`, `nord`, `dracula`, `catppuccin`, `monokai`, `gruvbox`, `solarized`), all **21** `SHADER_PALETTES` (incl. `sky-cobalt` + 4 WCAG AAA), all **29** `STUDIO_PALETTES` (incl. legacy variants `asciify-gold`, `riso-duo`, `paper-dark`, `pastel-dark`), a single `#hex`, or comma-separated hex stops. |
| `--finish <name>` | Surface finish for `bg`: `plain`, `ascii`, `hybrid`, `grain`, `gradient`, `bayer`, `halftone`, `mercury`, `prism`, `foil`, or `silk` (11 finishes). |
| `--seed <n>` | Deterministic integer seed for `bg` renders so identical inputs produce bit-identical frames across machines. |
| `--time <sec>` | Explicit simulation timestamp in seconds for deterministic `bg` renders (overrides `--frame` / `--fps`). Pair with `bg --speed <n>` (0–5) to scale background motion speed. |
| `--contrast <n>`, `--brightness <n>`, `--gamma <n>` | Tone shaping, in every mode: contrast 0 to 3 (1), brightness -1 to 1 (0), gamma 0.1 to 5 (1, above opens the shadows). |
| `--invert` | Inverts the picture before converting it. |
| `--auto` | Contrast, gamma and brightness chosen for the picture by a small trained model (`autoTone`); flags given still win. Best for photos. |
| `--net` | Shape mode with `glyphNet`, the learned character matcher: sharper line art and type, slower (stills only). |
| `--threshold <0–1>` | Where a pixel lights in braille, half, quad, sextant, and octant without colour (0.5): lower lights more. |
| `--flip <h\|v\|hv>` | Mirrors the picture or video left to right, upside down, or both. |
| `--crop <x,y,w,h>` | Part of the picture or video: pixels, or fractions when all four are 1 or less (`0.25,0,0.5,1` is the middle half). |
| `--fps <n>` | Frames a second for video, a model's turn and their animated SVG (a GIF keeps its own timing). Video defaults to its own rate, at most 12 in a file and 30 in a terminal. |
| `--frames <n>` | Frames written to a file: 48 by default for video (from the start), 36 for a model's turn, every frame of a GIF. |
| `--loop`, `--no-loop` | Loop, or play once and hold the last frame (also `--once`). Files loop by default, a GIF as its own loop count says; video in a terminal plays once. |
| `--still` | Only the first frame, or one view of a model, and never play. |
| `--frame <n>` | One frame of an animation or a video, counted from 0. |
| `--start <time>` | Where a video starts: seconds (`90`), `mm:ss` or `hh:mm:ss`. |
| `--spin [deg/s]` | Turn a model: in a terminal at that speed (default 30; 0 holds it still); in a file, one full turn over `--frames` (a negative speed turns the other way). |
| `--yaw <deg>`, `--pitch <deg>`, `--zoom <n>`, `--fov <deg>`, `--up <y\|z>` | The view: yaw 30 and pitch 20 by default, zoom 1 frames the model, field of view 30 (0 is orthographic); `--up z` for z-up files. |
| `--shade <kind>` | `lit` (default), `toon` (flat bands), `normals`, `depth`. |
| `--paint <#hex>` | One colour for the whole model. |
| `--outline <0–1>` | Lines where surfaces overlap and at sharp creases. Default 0.65. |
| `--font-size <px>`, `--title <text>` | SVG and HTML: the font size (default 12), and an accessible name (without one the SVG is `aria-hidden`). Pictures: the cell height (default 20). |
| `--background <#hex\|transparent>`, `--ink <#hex>`, `--dark-ink <#hex>` | A ground (SVG is transparent without one, pictures black or white; `--bg` for short), the ink of uncoloured art, and the ink where the reader prefers a dark scheme (SVG). `--ink` and `--dark-ink` mean one colour: they turn the picture's colours off unless `--color` is given. From 4.36 `--ink` colours ANSI and modules too. The `#` is optional. |
| `--ink <#hex,#hex,…>` | Two or more colours make a ramp (4.36): each character takes the colour at its tone, from the first colour for the faintest to the last for the densest, over the picture's own range of tones; a banner runs the ramp across from left to right. In every format that has colour. |
| `--text <text>`, `--font <name>` | A banner in a figlet font, as text, SVG or HTML: Standard (default), Slant, Small, Big, Banner, Block, Bubble, Digital, Doom, Lean, Mini, Script, Shadow, Speed, "Star Wars", Stop, Straight, Thin, 3-D, Univers, Wavy, "ANSI Shadow", Colossal, and from 4.37 Banner3, Isometric1, Ghost, Graffiti, "Larry 3D", Ogre, Bloody and Cyberlarge (31). These come with the engine; any other figlet font needs `figlet` installed beside it. |
| `--webcam` | The camera, through ffmpeg (macOS and Linux; also `--camera`). |
| `--skill` | Prints this skill, its links made absolute so they open from anywhere, from the installed package (4.36). |
| `-h, --help`, `-v, --version` | Help, and the version. |

A value follows its flag after a space or `=` (`-w 80`, `--width=80`). 3D options in more depth: [model.md](model.md). The same conversion as a library,
in Node, workers and edge runtimes: [headless.md](headless.md).

## As an MCP server (4.38)

Connect with zero install over **remote Streamable HTTP** (`https://asciify.org/mcp` — **13 tools**, **22 recipes**, **10 prompts**, `outputSchema`, `completion/complete`) or run locally over **stdio** via `asciify-engine mcp` (adds local `asciify_image`, `asciify_text`, and `asciify_background_frame` — **16 tools** total). See [agents-mcp.md](agents-mcp.md) for all 8 client configs and `npx asciify-engine init`:

```bash
claude mcp add --transport http asciify https://asciify.org/mcp
claude mcp add asciify -- npx -y asciify-engine mcp
```

```json
{ "mcpServers": { "asciify": { "command": "npx", "args": ["-y", "asciify-engine", "mcp"] } } }
```

| Tool | Transport | What it does |
| --- | --- | --- |
| `asciify_image` | stdio | Convert a local/URL image, GIF, video, 3D model, built-in shape (`torus`, `knot`, `sphere`, `cube`, `icosahedron`), or base64 attachment to ASCII/Braille/Octant text, SVG, HTML, JSON, PNG, or splash module — including all 19 OKLab dither engines and 3D camera/shading options (`yaw`, `pitch`, `zoom`, `fov`, `up`, `shade`, `paint`, `outline`, `spin`). |
| `asciify_text` | stdio | Render a FIGlet banner in any of the 31 built-in fonts (`Standard`, `Slant`, `ANSI Shadow`, …). |
| `asciify_background_frame` | stdio | Deterministically render a single frame of any of the 25 curated backgrounds in pure Node (zero DOM/WebGL) to text, SVG, ANSI, JSON, or PNG across all 11 finishes and 19 OKLab dither engines. |
| `asciify_catalog` | HTTP & stdio | Browse all 26 entries, 25 backgrounds, 11 finishes, 23 GPU marks (incl. 2×4 `braille`/`octant`), 12 hovers, 8 clicks, 25 components, 27 shadcn items, 51 Studio styles, 56 `KIT_STYLES`, 19 dither engines, 31 charsets, 21 `PALETTES` / 21 `SHADER_PALETTES` / 29 `STUDIO_PALETTES`, and creative authoring hatches (`outputSchema` + `structuredContent`). |
| `asciify_recipe` | HTTP & stdio | Copy-ready React, Next.js, Vue/Nuxt, Svelte/SvelteKit, Angular, Astro, SolidJS, standalone Web Components (`/elements` + CDN `/elements/auto`), Remotion, custom hover/click, stateful paint, live cell-program, Python, and ASCII canvas editor recipes (**22** total). |
| `asciify_background_code` | HTTP & stdio | Generate and validate ready-to-paste code for any background preset, finish, palette, charset, hover, click, mark, post, depth, and deterministic video frame/fps across React, Next.js, Vue, Nuxt, Svelte, Angular, Astro, SolidJS, standalone Web Components (`/elements`), Remotion, Hyperframes, Vanilla TS, HTML, and shadcn (`@/components/asciify/<slug>`). |
| `asciify_component_code` | HTTP & stdio | Generate strictly-typed copy-paste React, Next.js, Vue, Svelte, Angular, Astro, SolidJS, Web Components, Vanilla TS, or shadcn code (importing `@/components/asciify/<slug>` + exact `npx shadcn@latest add` / `@asciify/<slug>` across all 27 registry items) for all 25 catalog components. |
| `asciify_validate` | HTTP & stdio | Validate Asciify configs and audit TS/TSX/JS snippets for removed/deprecated APIs, retired preset/hover IDs, or non-deterministic Remotion bugs (`outputSchema` + `structuredContent`). |
| `asciify_recommend` | HTTP & stdio | Deterministic weighted recommender returning top-3 ranked entries, presets, components, or creative authoring hatches for any goal and constraints (`zeroWebgl`, `video`, `framework`, `lightMode`, `nodeOnly`) (`outputSchema` + `structuredContent`). |
| `asciify_dither_svg` | HTTP & stdio | Generate zero-WebGL tileable SVG/CSS dither patterns (`bayer4`, `bayer8`, `blue-noise`, `halftone`, `lines`, `dots`) (`outputSchema` + `structuredContent`). |
| `asciify_fix_diagram` | HTTP & stdio | Line up a box-drawing diagram whose edges wander ([diagram.md](diagram.md)). |
| `asciify_table`, `asciify_box`, `asciify_tree` | HTTP & stdio | Build a table, box, or file tree aligned for CJK and emoji. |
| `asciify_options` | HTTP & stdio | List modes, named character sets, fonts, formats, shapes, and docs topics. |
| `asciify_docs` | HTTP & stdio | Return any of the **34** skill reference pages (plus `skill` = 35 topics) by topic (`skill`, `frameworks`, `backgrounds-index`, `agents-mcp`, `python`, `compare`, `kit`, `components`, `canvas`, `live`, `video-frameworks`, `dither`, `headless`, `cli` …). |

Each local conversion tool runs the CLI engine directly, so it behaves identically to the flags above. Video requires `ffmpeg` on the machine.

## Diagrams (4.39)

`--fix [file]` lines up a box-drawing diagram read from a file or standard input and writes it to standard output (or `-o`):
`pbpaste | npx asciify-engine --fix`. See [diagram.md](diagram.md).
