import { FIELD_SURFACES } from '../field/field-model';
import { BACKGROUND_FRAME_PRESETS } from '../headless/frame-render';
import { BACKGROUND_GROUPS } from '../taxonomy';
import { BANNER_FONTS } from './banner';
import { wrapText, type Style } from './style';

/* `asciify-engine --help` and dedicated subcommand help texts (`bg`, `mcp`, `banner`). */

type Row = [flags: string, text: string];
interface Section { title: string; note?: string; rows?: Row[]; after?: string; examples?: Row[] }

const SECTIONS: Section[] = [
  {
    title: 'Usage',
    examples: [
      ['asciify-engine <file, URL or -> [options]', ''],
      ['asciify-engine bg shaderArcs --fps 30 --frames 90 -o hero.mp4', 'Render any of the 25 generative backgrounds deterministically.'],
      ['asciify-engine dither photo.png --algorithm atkinson -o out.png', 'OKLab pixel dithering or zero-WebGL SVG/CSS dither patterns.'],
      ['asciify-engine torus', 'A spinning donut. Also knot, sphere, cube and icosahedron.'],
      ['asciify-engine banner "Hello" --font Slant', 'A banner in a figlet font (alias: --text).'],
    ],
  },
  {
    title: 'Subcommands',
    rows: [
      ['bg <preset>', 'Render any of the 25 generative backgrounds (live TTY preview, PNG/GIF/MP4/WebM, numbered frames, or raw-rgba). Run `bg --help`.'],
      ['dither <img|pattern>', 'OKLab pixel dithering to PNG/GIF/ANSI, or zero-WebGL SVG/CSS patterns (`dither pattern`). Run `dither --help`.'],
      ['diagram <cmd>', 'Box-drawing tools: `fix`, `box`, `table` (CSV/TSV/JSON), and `tree`. Run `diagram --help`.'],
      ['banner <text|->', 'Render a FIGlet banner from text or stdin. Run `banner --help`.'],
      ['compress <video>', 'Compress a looping hero video or GIF into a ~20 KB APF1 procedural field. Run `compress --help`.'],
      ['list [category]', 'List presets, palettes, charsets, finishes, dithers, marks, fonts, or shapes (`--json`).'],
      ['doctor', 'Check Node.js, ffmpeg, ffprobe, sharp, terminal colors/theme, and MCP readiness (`--json`).'],
      ['validate <file|->', 'Validate an Asciify JSON config or snippet via validateAsciify() (`--json`).'],
      ['init', 'Detect framework and print/write MCP + @asciify shadcn configs (`--client`, `--yes`, `--json`).'],
      ['mcp', 'Serve the Model Context Protocol (MCP) server on stdio (`mcp --help` for setup).'],
    ],
  },
  {
    title: 'Input',
    note: 'Images: PNG, APNG, JPEG, GIF, BMP, PNM and QOI, and WebP, AVIF and TIFF through sharp or ffmpeg. Video (MP4, WebM, MOV and more) through ffmpeg. 3D models: glTF and GLB, OBJ, STL and PLY. Asciinema v2 recordings (.cast, file or stdin) to animated SVG, GIF, text or replay. A URL, or - for standard input.',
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
      ['--theme <name>', 'Terminal theme for .cast recordings: dark, light, dracula, nord, amber or green.'],
      ['--contrast <n>', '0 to 3. Default 1.'],
      ['--brightness <n>', '-1 to 1. Default 0.'],
      ['--gamma <n>', '0.1 to 5. Default 1; above 1 opens the shadows.'],
      ['--invert', 'Invert the picture first.'],
      ['--net', 'Shape mode with GlyphNet, the learned glyph matcher: sharper, slower (stills).'],
      ['--auto', 'Pick contrast, gamma and brightness for the picture (those not given).'],
      ['--threshold <0-1>', 'Where a pixel lights in braille, half, quad, sextant and octant without colour.'],
      ['--flip <h|v|hv>', 'Mirror left to right, upside down, or both.'],
      ['--crop <x,y,w,h>', 'Part of the picture: pixels, or fractions such as 0.25,0,0.5,1.'],
    ],
  },
  {
    title: 'Ink',
    rows: [
      ['--ink <#hex>', "One colour for the characters, instead of the picture's. Several make a ramp, such as '#1d4d2b,#3ccf7e,#e8ffd9': faint characters take the first, dense ones the last, and a banner's run across it."],
      ['--dark-ink <#hex>', 'The ink in dark mode, for SVG and HTML.'],
      ['--background <#hex>', 'The ground of SVG, HTML, .cast and pictures, or transparent.'],
      ['--font-size <px>', 'The text size of SVG, HTML and .cast, and cell height of pictures (20).'],
      ['--title <text>', "The SVG, HTML or .cast file's title."],
    ],
  },
  {
    title: 'Animation',
    note: 'For GIF, APNG, video, .cast and 3D.',
    rows: [
      ['--fps <n>', 'Frames a second for video, 3D, .cast and animated SVG.'],
      ['--frames <n>', "Frames to write to a file. Default 48 for video, 36 for a model's turn."],
      ['--no-loop', 'Play once.'],
      ['--still', 'The first frame only, or one view of a model.'],
      ['--frame <n>', 'One frame, from 0.'],
      ['--time <sec>', 'Explicit deterministic timestamp in seconds (for `bg` frames).'],
      ['--seed <n|str>', 'Deterministic PRNG seed (for `bg` simulations and video pipelines).'],
      ['--speed <n>', 'Animation speed multiplier, 0 to 5 (for `bg` presets and .cast).'],
      ['--start <time>', 'Where a video starts: seconds, mm:ss or hh:mm:ss.'],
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
      ['banner <text|->', 'Render text (or stdin) as a FIGlet banner (`--text` is an alias).'],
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
    rows: [
      ['diagram <cmd>', '`fix`, `box`, `table`, or `tree` — measured by grapheme columns (CJK & emoji safe).'],
      ['--fix [file]', 'Alias for `diagram fix`: lines up a wandering box-drawing diagram.'],
    ],
    examples: [['pbpaste | asciify-engine --fix', 'The diagram on the clipboard, lined up.']],
  },
  {
    title: 'Agents',
    rows: [
      ['--skill', 'How to use this command, written for coding agents and matching this version.'],
      ['mcp', 'Serves the command as MCP tools on standard input and output, for Claude, Cursor, VS Code and other clients.'],
    ],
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

function renderSections(header: string, sections: Section[], width: number, style: Style): string {
  const flagWidth = 24, indent = '  ';
  const room = Math.max(24, width - flagWidth - indent.length);
  const out = [header, ''];
  const note = (text: string) => { for (const line of wrapText(text, width - indent.length)) out.push(indent + line); };
  for (const section of sections) {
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

/** The top-level help, `width` characters wide, styled when `style` is on. */
export function helpText(width: number, style: Style): string {
  return renderSections(
    `${style.bold('asciify-engine')}  Pictures, video, 3D models and text in characters.`,
    SECTIONS,
    width,
    style,
  );
}

/** Dedicated help for `asciify-engine bg --help`. */
export function bgHelpText(width: number, style: Style): string {
  const sections: Section[] = [
    {
      title: 'Usage',
      examples: [
        ['asciify-engine bg <preset> [options]', 'Live animated preview in a TTY; single frame or deterministic sequence to files/pipes.'],
      ],
    },
    {
      title: `Presets (${BACKGROUND_FRAME_PRESETS.length})`,
      rows: [
        ['Shaders (7)', BACKGROUND_GROUPS.shaders.join(', ')],
        ['Atmospheric (8)', BACKGROUND_GROUPS.atmospheric.join(', ')],
        ['Editorial (5)', BACKGROUND_GROUPS.editorial.join(', ')],
        ['Simulation (5)', BACKGROUND_GROUPS.simulation.join(', ')],
      ],
    },
    {
      title: `Surface finishes (${FIELD_SURFACES.length})`,
      note: FIELD_SURFACES.join(', '),
    },
    {
      title: 'Options',
      rows: [
        ['--finish <name>', 'Override the preset surface finish.'],
        ['--palette <name|#hex>', 'Named palette or comma-separated #hex stops.'],
        ['--mark <mark>', 'Cell mark: glyph, dot, braille, or octant.'],
        ['--glyph-order <mode>', 'Character ordering: tone, text, or scatter.'],
        ['--texture <style>', 'Simulation texture style: ramp or letters.'],
        ['--charset <name|str>', 'Named character set (31 sets) or custom ramp.'],
        ['--text <words>', 'Words for wordField or --glyph-order text.'],
        ['--dither <algo|none>', 'Enable dithering or select one of 19 OKLab dither engines.'],
        ['--dither-color-space', 'oklab (default), rgb, or luminance.'],
        ['--cell-size <px>', 'Cell size in pixels for pixel renders (2 to 256, default 8).'],
        ['-w, --width <px>', 'Pixel width for PNG/GIF/MP4/raw-rgba (default 640), or cols for text.'],
        ['-H, --height <px>', 'Pixel height for PNG/GIF/MP4/raw-rgba (default 360), or rows for text.'],
        ['--cols, --rows <n>', 'Character grid columns and rows independently of pixel size.'],
        ['--fps <n>', 'Frame rate in FPS (default 30 for export, 24 for live TTY).'],
        ['--frames <n>', 'Total frames to render (default 60 for video/GIF/raw-rgba sequences).'],
        ['--frame <n>', 'Render a single deterministic frame index (from 0).'],
        ['--time <sec>', 'Render at an explicit deterministic timestamp in seconds (1 frame unless --frames is set).'],
        ['--seed <n|str>', 'Deterministic seed for simulations and grain.'],
        ['--speed <0-5>', 'Animation speed multiplier.'],
        ['--still', 'Force a single frame instead of a sequence or live playback.'],
        ['-f, --format <fmt>', 'text, ansi, svg, html, json, png, gif, mp4, webm, or raw-rgba.'],
        ['-o, --output <file>', 'Output path, or numbered pattern like frames/f-%04d.png.'],
      ],
    },
    {
      title: 'Examples',
      examples: [
        ['asciify-engine bg shaderArcs', 'Live animated preview in your terminal (space pause, q/Ctrl+C quit).'],
        ['asciify-engine bg shaderArcs --time 1.5 -f raw-rgba', 'Single deterministic RGBA frame at t=1.5s.'],
        ['asciify-engine bg shaderPrism --finish hybrid --mark octant -o hero.png', 'High-resolution hybrid shader frame with Unicode 16.0 octants.'],
        ['asciify-engine bg shaderArcs --fps 30 --frames 90 -o hero.mp4', 'Deterministic 3-second shader video via ffmpeg.'],
        ['asciify-engine bg topographic --frames 60 -o frames/f-%04d.png', 'Numbered PNG sequence for Remotion / Hyperframes.'],
      ],
    },
  ];
  return renderSections(
    `${style.bold('asciify-engine bg')}  Generative backgrounds (25 presets · 11 finishes).`,
    sections,
    width,
    style,
  );
}

/** Dedicated help for `asciify-engine mcp --help`. */
export function mcpHelpText(width: number, style: Style): string {
  const sections: Section[] = [
    {
      title: 'Usage',
      examples: [
        ['asciify-engine mcp [--stdio]', 'Start the Model Context Protocol (MCP) server over stdin/stdout (16 tools, resources & prompts).'],
      ],
    },
    {
      title: 'Options',
      rows: [
        ['--stdio', 'Run over stdio JSON-RPC (default; accepted for client compatibility).'],
        ['-h, --help', 'Show MCP server setup instructions.'],
      ],
    },
    {
      title: 'Quick Setup',
      examples: [
        ['claude mcp add asciify -- npx -y asciify-engine mcp', 'Claude Code (local stdio server).'],
        ['asciify-engine init --client cursor,vscode,claude,codex --yes', 'Write MCP config files automatically for your editors.'],
        ['https://asciify.org/mcp', 'Hosted remote Streamable HTTP MCP endpoint (zero local install).'],
      ],
    },
    {
      title: 'JSON Config (.cursor/mcp.json or .mcp.json)',
      examples: [
        [
          '{\n  "mcpServers": {\n    "asciify": { "command": "npx", "args": ["-y", "asciify-engine", "mcp"] }\n  }\n}',
          '',
        ],
      ],
    },
  ];
  return renderSections(
    `${style.bold('asciify-engine mcp')}  Model Context Protocol server for AI coding agents.`,
    sections,
    width,
    style,
  );
}

/** Dedicated help for `asciify-engine banner --help`. */
export function bannerHelpText(width: number, style: Style): string {
  const sections: Section[] = [
    {
      title: 'Usage',
      examples: [
        ['asciify-engine banner <text|-> [options]', 'Render text (or stdin) as a FIGlet banner (alias: --text).'],
      ],
    },
    {
      title: 'Options',
      rows: [
        ['--font <name>', 'FIGlet font name (default: Standard).'],
        ['--ink <#hex[,#hex]>', 'Single ink color or comma-separated left-to-right gradient ramp.'],
        ['--dark-ink <#hex>', 'Ink color in dark mode for SVG and HTML.'],
        ['--background <#hex>', 'Background color or transparent.'],
        ['-w, --width <cols>', 'Wrap banner at this column width.'],
        ['-f, --format <fmt>', 'text, ansi, svg, html, json, png, gif, or module.'],
        ['-o, --output <file>', 'Write banner output to a file.'],
      ],
    },
    {
      title: `Built-in Fonts (${BANNER_FONTS.length})`,
      note: BANNER_FONTS.join(', '),
    },
    {
      title: 'Examples',
      examples: [
        ['asciify-engine banner "ASCIIFY" --font Slant', ''],
        ['echo "HELLO" | asciify-engine banner - --font "ANSI Shadow" \\\n  --ink "#ff6a3d,#ffd166" -o hi.svg', ''],
      ],
    },
  ];
  return renderSections(
    `${style.bold('asciify-engine banner')}  FIGlet banners to terminal, SVG, HTML, PNG or JS.`,
    sections,
    width,
    style,
  );
}
