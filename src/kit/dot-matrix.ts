/**
 * Figures and icons on a dot grid: the numerals and marks of a status display, drawn as crisp SVG so they stay sharp at any
 * size and in any colour (`currentColor`). The same grid the characters live on, without the GPU.
 */

/** 5 by 7 cells per character; narrow punctuation takes fewer columns. '#' is lit. */
const FONT: Record<string, string[]> = {
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '$': ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '%': ['##...', '##..#', '...#.', '..#..', '.#...', '#..##', '...##'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#...#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['..', '..', '..', '..', '..', '.#', '#.'],
  ':': ['.', '.', '#', '.', '#', '.', '.'],
  '·': ['.', '.', '.', '#', '.', '.', '.'],
  ' ': ['..', '..', '..', '..', '..', '..', '..'],
};

/** Marks: 7 by 7, a 13 by 13 seal whose check is cut out of the dots, and a 3 by 3 plus for a live line. */
const ICONS = {
  seal: [
    '...#######...', '..#########..', '.###########.', '##########.##', '#########..##', '##.#####..###', '##..###..####',
    '###..#..#####', '####...######', '#####.#######', '.###########.', '..#########..', '...#######...',
  ],
  plus: ['.#.', '###', '.#.'],
  check: ['.......', '......#', '.....##', '#...##.', '##.##..', '.###...', '..#....'],
  x: ['.......', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '.......'],
  alert: ['...#...', '...#...', '...#...', '...#...', '...#...', '.......', '...#...'],
  up: ['...#...', '..###..', '.#.#.#.', '...#...', '...#...', '...#...', '...#...'],
  spark: ['...#...', '...#...', '..###..', '#######', '..###..', '...#...', '...#...'],
  dot: ['.......', '..###..', '.#####.', '.#####.', '.#####.', '..###..', '.......'],
} as const;
export type PixelIconName = keyof typeof ICONS;

export interface DotMatrixOptions {
  /** CSS pixels from one dot's centre to the next. Default 4. */
  pitch?: number;
  /** Each dot's size as a share of the pitch, 0 to 1. Default 0.8. */
  dot?: number;
  /** 'round' dots (default) or 'square' pixels. */
  shape?: 'round' | 'square';
  /** Unlit dots drawn faintly behind the lit ones, 0 to 1. Default 0 (none). */
  ghost?: number;
  /** Spoken text. Default: the text itself (or the icon's name for an icon). */
  label?: string;
}

const NS = 'http://www.w3.org/2000/svg';
const lit = (rows: readonly string[]) => rows.map(row => [...row].map(c => c === '#'));

function draw(grid: boolean[][], options: DotMatrixOptions, label: string): SVGSVGElement {
  const pitch = options.pitch ?? 4, size = Math.min(1, Math.max(0.1, options.dot ?? 0.8)) * pitch, ghost = options.ghost ?? 0;
  const rows = grid.length, cols = Math.max(0, ...grid.map(row => row.length));
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${cols * pitch} ${rows * pitch}`);
  svg.setAttribute('width', String(cols * pitch));
  svg.setAttribute('height', String(rows * pitch));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.style.display = 'inline-block';
  svg.style.verticalAlign = 'baseline';
  svg.style.overflow = 'visible';
  const radius = options.shape === 'square' ? size * 0.18 : size / 2;
  // One path per tone keeps a long figure to two nodes.
  let on = '', off = '';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      const cx = x * pitch + (pitch - size) / 2, cy = y * pitch + (pitch - size) / 2, r = radius, s = size;
      const d = `M${cx + r} ${cy}h${s - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${s - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(s - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(s - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
      if (grid[y][x]) on += d; else if (ghost > 0) off += d;
    }
  }
  if (off) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', off); p.setAttribute('opacity', String(ghost)); svg.appendChild(p); }
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', on);
  svg.appendChild(p);
  return svg;
}

/**
 * Text on a 5 by 7 dot grid, as one SVG in `currentColor`: digits `0-9`, all uppercase letters `A-Z`,
 * `$ % + - / . , : ·`, and spaces. Other characters are left out. At the default pitch of 4 a figure stands 28px tall.
 */
export function dotMatrix(text: string, options: DotMatrixOptions = {}): SVGSVGElement {
  const chars = [...text.toUpperCase()].filter(c => FONT[c]);
  const grid: boolean[][] = Array.from({ length: 7 }, () => []);
  chars.forEach((c, i) => {
    const glyph = lit(FONT[c]);
    for (let y = 0; y < 7; y++) grid[y].push(...glyph[y], ...(i < chars.length - 1 ? [false] : []));
  });
  return draw(grid, options, options.label ?? text);
}

/**
 * A mark on the dot grid as one SVG in `currentColor`: check, x, alert, up, spark and dot (7 by 7), seal (13 by 13, the check
 * left unlit so it reads as dots, not a filled tile) and plus (3 by 3). Below a pitch of 3 the dots stop resolving.
 */
export function pixelIcon(name: PixelIconName, options: DotMatrixOptions = {}): SVGSVGElement {
  return draw(lit(ICONS[name]), options, options.label ?? name);
}

export const DOT_MATRIX_CHARACTERS = Object.keys(FONT).join('');
