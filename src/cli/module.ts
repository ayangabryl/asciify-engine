import type { AsciiGrid } from '../headless';

/*
 * Art as a module for another command line: the frames as data, and a few lines that print them for whatever terminal it
 * runs in (24-bit, 256 colours, or plain text in a pipe and under NO_COLOR), or reveal them in place. No dependencies.
 */

export type ModuleKind = 'esm' | 'cjs' | 'ts';

/** The kind of module a file name asks for: .cjs and .cts are CommonJS, .ts TypeScript, anything else an ES module. */
export function moduleKind(file: string | null): ModuleKind {
  const ext = /\.([a-z]+)$/i.exec(file ?? '')?.[1]?.toLowerCase();
  return ext === 'cjs' || ext === 'cts' ? 'cjs' : ext === 'ts' || ext === 'mts' ? 'ts' : 'esm';
}

const hexOf = (rgb: Uint8Array | null | undefined) => (rgb ? Buffer.from(rgb).toString('hex') : null);

export function gridsToModule(grids: AsciiGrid[], delays: number[], kind: ModuleKind, made: { version: string; command: string }): string {
  const { columns, rows } = grids[0];
  const art = {
    columns, rows,
    frames: grids.map((grid, i) => ({
      lines: grid.backgrounds ? grid.lines : grid.lines.map(line => line.replace(/\s+$/, '')), ink: hexOf(grid.colors), ground: hexOf(grid.backgrounds), delay: Math.round(delays[i] ?? 0),
    })),
  };
  const ts = kind === 'ts', t = (type: string) => (ts ? type : ''), out = kind === 'cjs' ? '' : 'export ';
  const json = JSON.stringify(art).replace(/("lines":)/g, '\n  $1');
  const body = `// Made with asciify-engine ${made.version} (https://asciify.org). To make it again:
//   ${made.command}
// print() writes the art for the terminal it runs in: 24-bit or 256 colours, or plain text in a pipe and under NO_COLOR.
// reveal() draws it in place, character by character (or plays its frames), where the output is a terminal.
${ts ? `type Stream = { write(text: string): unknown; isTTY?: boolean; columns?: number; rows?: number };
type Frame = { lines: string[]; ink: string | null; ground: string | null; delay: number };

` : ''}${out}const art${t(': { columns: number; rows: number; frames: Frame[] }')} = ${json};

const env${t(': Record<string, string | undefined>')} = typeof process === 'undefined' ? {} : process.env;
const stdout = ()${t(': Stream')} => process.stdout;

/** The colours a stream shows: 24 (bits), 8 (256 colours) or 0. */
${out}function colorsOf(stream${t(': Stream')} = stdout())${t(': 24 | 8 | 0')} {
  if ('NO_COLOR' in env && env.NO_COLOR !== '') return 0;
  const force = env.FORCE_COLOR;
  if (force === '0' || force === 'false' || (!stream.isTTY && !force) || env.TERM === 'dumb') return 0;
  if (force === '3' || /^(truecolor|24bit)$/i.test(env.COLORTERM || '') || env.WT_SESSION || /^(iTerm\\.app|WezTerm|vscode|ghostty|Hyper|WarpTerminal|Tabby|rio)$/.test(env.TERM_PROGRAM || '')) return 24;
  return 8;
}

const level = (v${t(': number')}) => (v < 48 ? 0 : v < 115 ? 1 : Math.floor((v - 35) / 40));
function code(hex${t(': string')}, at${t(': number')}, bits${t(': 24 | 8')}, layer${t(': number')}) {
  const r = parseInt(hex.slice(at, at + 2), 16), g = parseInt(hex.slice(at + 2, at + 4), 16), b = parseInt(hex.slice(at + 4, at + 6), 16);
  return bits === 24 ? \`\${layer};2;\${r};\${g};\${b}\` : \`\${layer};5;\${16 + 36 * level(r) + 6 * level(g) + level(b)}\`;
}

/** A frame as text: \`hidden(column, row)\` blanks a cell, \`scramble\` stands in for one about to appear. */
function draw(frame${t(': Frame')}, bits${t(': 24 | 8 | 0')}, hidden${t('?: (column: number, row: number) => 0 | 1 | 2')})${t(': string')} {
  return frame.lines.map((line, row) => {
    let text = '', open = '', column = 0;
    for (let ch of line) {
      const at = (row * art.columns + column) * 6, state = hidden ? hidden(column, row) : 0;
      column++;
      if (state === 1) ch = ' ';
      else if (state === 2 && ch !== ' ') ch = '.:-=+*#%@'.charAt(Math.floor(Math.random() * 9));
      const ground = bits && frame.ground && state !== 1 ? code(frame.ground, at, bits, 48) : '';
      // A bare space shows nothing, so it keeps whatever colour is open, unless that colour has a ground.
      if (ch === ' ' && !ground) {
        if (open.includes('48;')) { text += '\\x1b[0m'; open = ''; }
        text += ch;
        continue;
      }
      const ink = bits && frame.ink && ch !== ' ' ? code(frame.ink, at, bits, 38) : '';
      const next = ink && ground ? \`\${ink};\${ground}\` : ink || ground;
      if (next !== open) { text += next ? \`\\x1b[0;\${next}m\` : '\\x1b[0m'; open = next; }
      text += ch;
    }
    return open ? \`\${text}\\x1b[0m\` : text;
  }).join('\\n');
}

/** The art as text for \`stream\`, the first frame of an animation. */
${out}function splash(stream${t(': Stream')} = stdout())${t(': string')} {
  return draw(art.frames[0]${t('!')}, colorsOf(stream)) + '\\n';
}

/** Writes the art, unless the terminal is narrower than it. Returns whether it did. */
${out}function print(stream${t(': Stream')} = stdout())${t(': boolean')} {
  if (stream.columns && stream.columns < art.columns) return false;
  stream.write(splash(stream));
  return true;
}

/**
 * Draws the art in place in a terminal: a still resolves character by character over \`duration\` ms, an animation plays
 * \`loops\` times and stays on its last frame. Elsewhere (a pipe, a terminal too small) it prints, as print() does.
 */
${out}async function reveal(stream${t(': Stream')} = stdout(), { duration = 600, loops = 1 }${t(': { duration?: number; loops?: number }')} = {})${t(': Promise<boolean>')} {
  if (!stream.isTTY || (stream.rows && stream.rows <= art.rows)) return print(stream);
  if (stream.columns && stream.columns < art.columns) return false;
  const bits = colorsOf(stream), up = art.rows > 1 ? \`\\x1b[\${art.rows - 1}A\` : '';
  const show = (text${t(': string')}, first${t(': boolean')}) => stream.write(\`\${first ? '' : \`\\r\${up}\`}\\x1b[?2026h\${text.replace(/\\n/g, '\\x1b[K\\n')}\\x1b[K\\x1b[?2026l\`);
  const pause = (ms${t(': number')}) => new Promise(resolve => setTimeout(resolve, ms));
  // The cursor comes back however this ends: done, an error, the process exiting, or Ctrl+C. On Ctrl+C the signal goes on
  // as before when nothing else listens for it, and the drawing stops when something does.
  let stopped = false;
  const restore = () => { stream.write('\\x1b[?25h'); };
  const interrupt = () => {
    stopped = true;
    restore();
    if (process.listenerCount('SIGINT') === 0) process.kill(process.pid, 'SIGINT');
  };
  process.once('exit', restore);
  process.once('SIGINT', interrupt);
  stream.write('\\x1b[?25l');
  const first = art.frames[0]${t('!')};
  try {
    if (art.frames.length > 1) {
      let fresh = true;
      for (let loop = 0; loop < loops && !stopped; loop++) for (const frame of art.frames) {
        if (stopped) break;
        show(draw(frame, bits), fresh);
        fresh = false;
        await pause(frame.delay || 80);
      }
    } else {
      // Each cell appears when a sweep from the top left reaches it, a little early or late, and flickers just before.
      const jitter = first.lines.map(line => Array.from(line, () => Math.random() * 0.18));
      const start = Date.now();
      for (let fresh = true; !stopped; fresh = false) {
        const p = Math.min(1, (Date.now() - start) / duration) * 1.35 - 0.15;
        show(draw(first, bits, (column, row) => {
          const at = 0.75 * (column / art.columns) + 0.25 * (row / art.rows) + (jitter[row]?.[column] ?? 0) - 0.09;
          return at > p + 0.12 ? 1 : at > p ? 2 : 0;
        }), fresh);
        if (p >= 1) break;
        await pause(16);
      }
      show(draw(first, bits), false);
    }
  } finally {
    stream.write('\\n');
    restore();
    process.off('exit', restore);
    process.off('SIGINT', interrupt);
  }
  return true;
}
${kind === 'cjs' ? '\nmodule.exports = { art, colorsOf, splash, print, reveal };\n' : ''}`;
  return body;
}
