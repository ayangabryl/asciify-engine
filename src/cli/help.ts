import { wrapText, type Style } from './style';

/* `asciify-engine --help`: sections of options, set in two columns and wrapped to the terminal. */

type Row = [flags: string, text: string];
interface Section { title: string; note?: string; rows?: Row[]; after?: string; examples?: Row[] }

const SECTIONS: Section[] = [
  {
    title: 'Usage',
    examples: [
      ['asciify-engine <file, URL or -> [options]', ''],
      ['asciify-engine bg shaderArcs --fps 30 --frames 90 -o hero.mp4', 'Render any of the 25 generative backgrounds deterministically.'],
      ['asciify-engine torus', 'A spinning donut. Also knot, sphere, cube and icosahedron.'],
      ['asciify-engine --text "Hello"', 'A banner in a figlet font.'],
    ],
  },
  {
    title: 'Input',
    note: 'Images: PNG, APNG, JPEG, GIF, BMP, PNM and QOI, and WebP, AVIF and TIFF through sharp or ffmpeg. Video (MP4, WebM, MOV and more) through ffmpeg. 3D models: glTF and GLB, OBJ, STL and PLY. Asciinema v2 recordings (.cast) to animated SVG, GIF, text or live replay. A URL, or - for standard input.',
    rows: [['--webcam', 'The camera, through ffmpeg.']],
  },
  {
    title: 'Output',
    rows: [
      ['-o, --output <file>', "Write a file: .txt, .ans, .svg, .html or .json, a picture: .png (APNG when it moves), .gif, .mp4 or .webm, or a module for your own command: .mjs, .cjs or .ts. With several inputs, put {name} in it or name a folder: -o 'art/{name}.svg'."],
      ['-f, --format <name>', 'text, ansi, svg, html, json, png, gif, mp4, webm, module or raw-rgba. Default: ANSI in a terminal, where animations and models play; text in a pipe. Naming a format prints once and exits.'],
      ['-w, --width <n>', 'Characters across, or pixel width on `bg` (1 to 8192).'],
      ['-H, --height <n>', 'Rows, or pixel height on `bg` (1 to 8192).'],
      ['--cols, --rows <n>', 'Character grid size, separate from pixel size on `bg`.'],
      ['--cell-aspect <n>', "A character cell's height over its width. Default 2."],
    ],
  },
  {
    title: 'Look',
    rows: [
      ['-m, --mode <mode>', 'shape (default: characters that follow edges), tone (a brightness ramp), or braille, half, quad, sextant or octant (Unicode 16.0 2×4 blocks). Also --tone, --braille, --octant and the rest.'],
      ['-c, --charset <chars>', 'The characters to use, or any of the 31 named sets: standard, detailed, letters, technical, blocks, braille, kanji, katakana, box, geometric, stars…'],
      ['--relief', 'Light flat art, such as a logo, from its own shape: bright beside its cut-outs, quiet at its edge. With --tone, the characters follow the light.'],
      ['--color, --no-color', 'Colour from the picture. Default: on in a colour terminal, SVG and HTML.'],
      ['--256', '256 colours instead of 24-bit.'],
      ['--light, --dark', "Dark characters on a light ground, or light on dark. Default: the terminal's own."],
      ['--dither <kind>', 'diffuse, ordered, none, or any of the 19 OKLab dither engines (floyd-steinberg, atkinson, riemersma, blue-noise, bayer2..bayer16, halftone, stucki, jarvis, sierra, burkes, lines, radial…).'],
      ['--palette <name|#hex>', 'Named palette (thermal-violet, nord, dracula, riso-vermilion, gameboy…) or comma-separated hex stops for backgrounds and OKLab dithering.'],
      ['--finish <name>', 'Surface finish for `bg`: plain, ascii, hybrid, grain, gradient, bayer, halftone, mercury, prism, foil or silk.'],
      ['--contrast <n>', '0 to 3. Default 1.'],
      ['--brightness <n>', '-1 to 1. Default 0.'],
      ['--gamma <n>', '0.1 to 5. Default 1; above 1 opens the shadows.'],
      ['--invert', 'Invert the picture first.'],
      ['--net', 'Shape mode with GlyphNet, the learned glyph matcher: sharper, slower (stills).'],
      ['--auto', 'Pick contrast, gamma and brightness for the picture (those not given).'],
      ['--threshold <0-1>', 'Where a pixel lights in braille, half, quad and sextant without colour.'],
      ['--flip <h|v|hv>', 'Mirror left to right, upside down, or both.'],
      ['--crop <x,y,w,h>', 'Part of the picture: pixels, or fractions such as 0.25,0,0.5,1.'],
    ],
  },
  {
    title: 'Ink',
    rows: [
      ['--ink <#hex>', "One colour for the characters, instead of the picture's. Several make a ramp, such as '#1d4d2b,#3ccf7e,#e8ffd9': faint characters take the first, dense ones the last, and a banner's run across it."],
      ['--dark-ink <#hex>', 'The ink in dark mode, for SVG and HTML.'],
      ['--background <#hex>', 'The ground of SVG, HTML and pictures, or transparent.'],
      ['--font-size <px>', 'The text size of SVG and HTML, and the cell height of pictures (20).'],
      ['--title <text>', "The SVG or HTML file's title."],
    ],
  },
  {
    title: 'Animation',
    note: 'For GIF, APNG, video and 3D.',
    rows: [
      ['--fps <n>', 'Frames a second for video, 3D and animated SVG.'],
      ['--frames <n>', "Frames to write to a file. Default 48 for video, 36 for a model's turn."],
      ['--no-loop', 'Play once.'],
      ['--still', 'The first frame only, or one view of a model.'],
      ['--frame <n>', 'One frame, from 0.'],
      ['--time <sec>', 'Explicit deterministic timestamp in seconds (for `bg` frames).'],
      ['--seed <n|str>', 'Deterministic PRNG seed (for `bg` simulations and video pipelines).'],
      ['--speed <n>', 'Animation speed multiplier, 0 to 5 (for `bg` presets).'],
      ['--start <time>', 'Where a video starts: seconds, mm:ss or hh:mm:ss.'],
    ],
  },
  {
    title: 'Generative backgrounds & video pipelines',
    rows: [
      ['bg <preset>', 'Render any of the 25 backgrounds deterministically (shaderArcs, shaderThermal, shaderPrism, topographic, ribbon, fluid, halo…) to .mp4, .webm, .gif, .png, .svg, numbered PNGs (`-o frames/frame-%04d.png`), or `-f raw-rgba` piped to ffmpeg.'],
      ['compress <video-or-gif>', 'Compress a looping hero video or GIF into a ~20 KB APF1 procedural field (`-o hero.apf.json`, `--rank`, `--harmonics`).'],
    ],
    examples: [
      ['asciify-engine bg shaderArcs --fps 30 --frames 90 -o hero.mp4', 'Deterministic 3-second shader video via ffmpeg.'],
      ['asciify-engine bg topographic --frames 60 -o frames/f-%04d.png', 'Numbered PNG sequence for Remotion / Hyperframes.'],
    ],
  },
  {
    title: '3D models',
    rows: [
      ['--spin <deg/s>', 'Turn the model. Default 30 in a terminal; 0 holds it still.'],
      ['--yaw <deg>', 'The view, around and up and down: --pitch <deg>.'],
      ['--zoom <n>', 'Closer above 1. --fov <deg> sets the lens, --up <y|z> which way is up.'],
      ['--shade <kind>', 'lit (default), toon, normals or depth.'],
      ['--paint <#hex>', 'One colour for the whole model.'],
      ['--outline <0-1>', 'Lines where surfaces overlap and at sharp creases. Default 0.65.'],
    ],
    after: 'In a terminal: drag or use the arrow keys to turn it, + and - or the wheel to zoom, space to pause, r to reset and q to quit.',
  },
  {
    title: 'Banners',
    rows: [
      ['--text <text>', 'The text as a banner.'],
      ['--font <name>', 'Standard (default), Slant, ANSI Shadow, Big, Doom, Graffiti, Isometric1, Colossal and 23 more.'],
    ],
  },
  {
    title: 'A splash for your CLI',
    rows: [['-o splash.mjs', 'A module with the art and two functions, and no dependencies: print() writes it for the terminal it runs in (24-bit or 256 colours, or plain text in a pipe and under NO_COLOR), and reveal() draws it in place. .cjs for CommonJS, .ts for TypeScript.']],
    examples: [["asciify-engine logo.png --relief --tone -c standard \\\n  --ink '#1d4d2b,#3ccf7e,#e8ffd9' -o splash.mjs", 'Lit like the splash this command opens with, in a ramp of greens.']],
  },
  {
    title: 'Diagrams',
    rows: [['--fix [file]', 'Lines up a box-drawing diagram (a file, or standard input) whose edges wander, as diagrams written by language models do: emoji and CJK take two columns, and borders and edges a space off are put back in line.']],
    examples: [['pbpaste | asciify-engine --fix', 'The diagram on the clipboard, lined up.']],
  },
  {
    title: 'Agents',
    rows: [['--skill', 'How to use this command, written for coding agents and matching this version.'], ['mcp', 'Serves the command as MCP tools on standard input and output, for Claude, Cursor, VS Code and other clients.']],
    after: 'In a pipe the command writes plain text with no escape codes, and its messages and errors go to standard error.',
  },
  {
    title: 'Examples',
    examples: [
      ['asciify-engine photo.jpg --half', 'Two colour pixels a character.'],
      ['asciify-engine logo.png --light -o logo.svg', 'A vector file for a README.'],
      ['asciify-engine loop.gif -o loop.svg', 'An animated SVG that plays on GitHub.'],
      ['asciify-engine clip.mp4 --frames 120 -o clip.gif', ''],
      ["asciify-engine *.jpg -o 'ascii/{name}.svg'", 'Several files at once.'],
      ['asciify-engine helmet.glb', 'Turn a 3D model with the mouse.'],
      ['curl -s https://example.com/cat.png | asciify-engine - --braille', ''],
    ],
  },
  { title: '', rows: [['-h, --help', 'This help.'], ['-v, --version', 'The version.']] },
];

/** The help, `width` characters wide, styled when `style` is on. */
export function helpText(width: number, style: Style): string {
  const flagWidth = 24, indent = '  ';
  const room = Math.max(24, width - flagWidth - indent.length);
  const out = [`${style.bold('asciify-engine')}  Pictures, video, 3D models and text in characters.`, ''];
  const note = (text: string) => { for (const line of wrapText(text, width - indent.length)) out.push(indent + line); };
  for (const section of SECTIONS) {
    if (section.title) out.push(style.bold(section.title.toUpperCase()));
    if (section.note) note(section.note);
    for (const [flags, text] of section.rows ?? []) {
      const lines = wrapText(text, room);
      if (flags.length > flagWidth - 2) out.push(indent + flags, ...lines.map(line => indent + ' '.repeat(flagWidth) + line));
      else out.push(indent + flags.padEnd(flagWidth) + lines[0], ...lines.slice(1).map(line => indent + ' '.repeat(flagWidth) + line));
    }
    if (section.after) note(section.after);
    for (const [command, text] of section.examples ?? []) {
      out.push(...command.split('\n').map(line => indent + line));
      if (text) out.push(...wrapText(text, width - indent.length * 3).map(line => indent.repeat(3) + style.dim(line)));
    }
    out.push('');
  }
  return out.join('\n');
}
