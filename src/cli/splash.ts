import { toAsciiGrid } from '../headless';
import { wrapText, type Style } from './style';

/*
 * What `asciify-engine` shows when it is run on its own in a terminal: the Asciify mark in characters, the asterisk cut from
 * an ink tile, lit from the cut outwards, twisting open the way the site's header mark does; then how to start.
 */

const RAMP = ' .:-=+*#%@';
const SUPERSAMPLE = 2;

/** Grey levels, 0–255, of the mark: `angle` turns the asterisk (degrees), `scale` grows it from nothing. */
function markPixels(width: number, height: number, angle: number, scale: number, hub: number): Uint8Array {
  const data = new Uint8Array(width * height);
  const arms = [0, 60, -60].map(d => ((d + angle) * Math.PI) / 180).map(a => [Math.cos(a), Math.sin(a)] as const);
  // The arms a unit wider than the logo's 11: at a cell a character the thinner cut breaks up.
  const half = 6.5 * scale, long = 27 * scale;
  for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
    let sum = 0;
    for (let sy = 0; sy < SUPERSAMPLE; sy++) for (let sx = 0; sx < SUPERSAMPLE; sx++) {
      // The tile fills the grid edge to edge (the logo's 4-unit margin left out), so its edges fall on whole cells.
      const x = 4 + ((px + (sx + 0.5) / SUPERSAMPLE) / width) * 92, y = 4 + ((py + (sy + 0.5) / SUPERSAMPLE) / height) * 92;
      // The tile: a 92-unit square with 26-unit corners, as in the logo. `edge` is how far inside it the point is.
      const ox = Math.abs(x - 50) - 20, oy = Math.abs(y - 50) - 20;
      const edge = 26 - Math.hypot(Math.max(ox, 0), Math.max(oy, 0)) - Math.min(Math.max(ox, oy), 0);
      if (edge <= 0) continue;
      // The asterisk, the cut: `cut` is the distance to the nearest of its three bars.
      let cut = 1e9;
      const dx = x - 50, dy = y - 50;
      for (const [c, s] of arms) {
        const u = Math.abs(dx * c + dy * s) - half, v = Math.abs(dy * c - dx * s) - long;
        cut = Math.min(cut, Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0));
      }
      if (cut <= 0) continue;
      // Near the middle the tile between two arms narrows to less than a cell, which reads as stray characters: the cut
      // takes it, so the asterisk has a clean centre at any size.
      if (Math.hypot(dx, dy) < hub * scale) continue;
      // Lit from the cut: bright at its rim, falling to a quiet edge, with a little light from the top left.
      const rim = scale > 0.02 ? Math.exp(-cut / 7) : 0;
      const inset = Math.min(1, edge / 18), soft = inset * inset * (3 - 2 * inset);
      const key = 1 - Math.hypot(x - 15, y - 10) / 130;
      sum += Math.min(1, 0.18 + 0.32 * soft + 0.55 * rim + 0.15 * key);
    }
    data[py * width + px] = Math.round((255 * sum) / (SUPERSAMPLE * SUPERSAMPLE));
  }
  return data;
}

/** The mark as rows of characters, `rows` high and twice as wide. */
export function markLines(rows: number, angle = 0, scale = 1): readonly string[] {
  const columns = rows * 2, width = columns * 4, height = rows * 8;
  // Between two arms 60° apart the tile is (distance - 13) units wide; it is kept from where that is over a cell across.
  const hub = 13 + (92 / (rows * 2)) * 1.2;
  const grid = toAsciiGrid({ data: markPixels(width, height, angle, scale, hub), width, height, channels: 1 }, {
    columns, rows, mode: 'tone', charset: RAMP, cellAspect: 2, levels: 'none', dither: false,
  });
  return grid.lines;
}

type Rgb = readonly [number, number, number];
// The site's neutrals: from the faintest character to the densest, on a dark ground and on a light one.
const DARK: Rgb[] = [[70, 70, 65], [150, 150, 143], [250, 250, 246]];
const LIGHT: Rgb[] = [[196, 196, 189], [120, 120, 113], [17, 17, 16]];

function inkAt(stops: Rgb[], t: number): Rgb {
  const at = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(at)), f = at - i;
  return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f)) as unknown as Rgb;
}

const grey256 = ([r, g, b]: Rgb) => 232 + Math.max(0, Math.min(23, Math.round(((r + g + b) / 3 - 8) / 10)));

/** A mark line in colour: each character in the neutral its density asks for. */
function paintLine(line: string, depth: 'truecolor' | '256' | false, light: boolean | null): string {
  if (!depth) return line.replace(/\s+$/, '');
  const stops = light ? LIGHT : DARK;
  let out = '', last = '';
  for (const ch of line.replace(/\s+$/, '')) {
    if (ch === ' ') { out += ch; continue; }
    const t = (RAMP.indexOf(ch) - 1) / (RAMP.length - 2);
    let code: string;
    // A ground of unknown colour: the terminal's own text colour, faint characters dim and dense ones bold, which reads
    // on any ground.
    if (light === null) code = t < 0.3 ? '\x1b[22;2m' : t >= 0.7 ? '\x1b[22;1m' : '\x1b[22m';
    else {
      const ink = inkAt(stops, t);
      code = depth === 'truecolor' ? `\x1b[38;2;${ink[0]};${ink[1]};${ink[2]}m` : `\x1b[38;5;${grey256(ink)}m`;
    }
    out += (code === last ? '' : code) + ch;
    last = code;
  }
  return out + (light === null ? '\x1b[22m' : '\x1b[39m');
}

export interface SplashOptions {
  columns: number;
  rows: number;
  style: Style;
  depth: 'truecolor' | '256' | false;
  /** The terminal's ground, or null when it did not say. */
  light: boolean | null;
  /** Twist the mark open. */
  motion: boolean;
}

const START: Array<[string, string]> = [
  ['asciify-engine photo.jpg', 'A picture, fitted to this terminal'],
  ['asciify-engine torus', 'A 3D model to turn with the mouse'],
  ['asciify-engine logo.png -o logo.svg', 'Art for a README or a site'],
  ['asciify-engine logo.png -o splash.mjs', 'A splash for your own CLI'],
  ['asciify-engine --help', 'Every option'],
  ['asciify-engine --skill', 'For your coding agent'],
];
const TAGLINE = 'Pictures, video, 3D models and text in characters.';
const width = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, '').length;

/**
 * The splash's layout for a terminal of this size: the mark above the text where there is height for it at 16 rows or
 * more, beside it where there is only width, smaller above it as a last resort, and the text alone below 11 rows of mark.
 */
function layout(o: SplashOptions) {
  const { style } = o, command = Math.max(...START.map(([c]) => c.length)), noted = 4 + command + 4 + 34;
  const commands = (notes: boolean) => START.map(([c, note]) => `  ${style.dim('$')} ${notes ? c.padEnd(command + 4) + style.dim(note) : c}`);
  // The title and tagline on one line where they fit, the tagline under the title where they do not.
  const title = (room: number) => (room >= 9 + TAGLINE.length ? [`${style.bold('Asciify')}  ${TAGLINE}`] : [style.bold('Asciify'), ...wrapText(TAGLINE, room)]);
  const below = [...title(o.columns - 2), '', style.dim('GET STARTED'), ...commands(o.columns - 2 >= noted)];
  const stacked = Math.min(20, o.rows - below.length - 5, Math.floor((o.columns - 4) / 2));
  // Beside the text, the mark may be as tall as the terminal allows, but leaves the text its width.
  const side = Math.min(18, o.rows - 4, Math.floor((o.columns - 2 - 4 - (command + 4)) / 2));
  const room = o.columns - 2 - side * 2 - 4;
  const beside = [...title(Math.min(room, 9 + TAGLINE.length)), '', style.dim('GET STARTED'), ...commands(room >= noted)];
  if (side >= 11 && side > stacked && beside.length <= side) return { mark: side, side: beside, text: [] };
  if (stacked >= 11) return { mark: stacked, side: null, text: below };
  return { mark: 0, side: null, text: below };
}

/** Writes the splash to `out`; with motion, the mark twists open in place over about half a second. */
export async function splash(out: NodeJS.WriteStream, o: SplashOptions): Promise<void> {
  const pad = '  ', { mark, side, text } = layout(o);
  // The whole block for one drawing of the mark: the mark with the text beside it or below it.
  const block = (art: readonly string[]) => {
    const painted = art.map(line => paintLine(line, o.depth, o.light));
    if (!side) return [...painted.map(line => pad + line), ...(art.length ? [''] : []), ...text.map(line => pad + line)];
    const top = Math.max(0, Math.floor((art.length - side.length) / 2));
    return painted.map((line, i) => {
      const words = side[i - top];
      return words === undefined ? pad + line : pad + line + ' '.repeat(Math.max(0, mark * 2 - width(line))) + '    ' + words;
    });
  };
  if (!mark) { out.write(['', ...block([]), '', ''].join('\n')); return; }
  const settled = markLines(mark);
  // Drawing in place counts lines, so it needs every line to fit the terminal without wrapping.
  const fits = block(settled).every(line => width(line) <= o.columns);
  if (!o.motion || !fits) { out.write(['', ...block(settled), '', ''].join('\n')); return; }

  // The header mark's opening: the arms grow over 520 ms (ease-out cubic) while a slightly under-damped spring turns
  // them from -120° onto the notch. Each frame redraws the block in place.
  const restore = () => out.write('\x1b[?25h');
  const interrupt = () => { restore(); process.exit(130); };
  process.once('exit', restore);
  process.once('SIGINT', interrupt);
  const first = block(markLines(mark, -120, 0));
  out.write('\x1b[?25l\n' + [...first, '', ''].join('\n'));
  const up = first.length + 1;
  const k = 170, c = 2 * Math.sqrt(k) * 0.72;
  let angle = -120, velocity = 0, t = 0;
  const step = 1 / 60, start = performance.now();
  while (t < 1.2) {
    const now = (performance.now() - start) / 1000;
    while (t < now) { velocity += (-k * angle - c * velocity) * step; angle += velocity * step; t += step; }
    const grow = Math.min(1, t / 0.52), scale = 1 - (1 - grow) ** 3;
    const done = grow >= 1 && Math.abs(angle) < 0.15 && Math.abs(velocity) < 2;
    const lines = block(done ? settled : markLines(mark, angle, scale));
    out.write(`\x1b[?2026h\x1b[${up}F${lines.join('\x1b[K\n')}\x1b[K\x1b[${up - lines.length + 1}E\x1b[?2026l`);
    if (done) break;
    await new Promise(resolve => setTimeout(resolve, 16));
  }
  restore();
  process.off('exit', restore);
  process.off('SIGINT', interrupt);
}
