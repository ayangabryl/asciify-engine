/* Type styles for what the command says to people: bold, dim, and the wrapping and columns of help and messages. */

export interface Style {
  /** Whether styles are written at all: a terminal, without NO_COLOR, FORCE_COLOR=0 or TERM=dumb. */
  readonly on: boolean;
  bold(text: string): string;
  dim(text: string): string;
  /** A failure's first word. */
  alert(text: string): string;
}

/** Styles for a stream: plain in a pipe, a file and under NO_COLOR, so what a script or an agent reads never changes. */
export function styleFor(stream: NodeJS.WriteStream): Style {
  const env = process.env;
  const on = !!stream.isTTY && !('NO_COLOR' in env && env.NO_COLOR !== '') && env.FORCE_COLOR !== '0' && env.FORCE_COLOR !== 'false' && env.TERM !== 'dumb';
  const wrap = (open: string, close: string) => (text: string) => (on && text ? `${open}${text}${close}` : text);
  return { on, bold: wrap('\x1b[1m', '\x1b[22m'), dim: wrap('\x1b[2m', '\x1b[22m'), alert: wrap('\x1b[1;31m', '\x1b[22;39m') };
}

/** Lines of at most `width` characters, broken at spaces. */
export function wrapText(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/ +/)) {
      if (line && line.length + 1 + word.length > width) { lines.push(line); line = word; }
      else line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  return lines;
}

/** Edit distance, for "did you mean". */
export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const held = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = held;
    }
  }
  return row[b.length];
}
