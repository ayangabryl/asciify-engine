import { padTo, textWidth, wrap } from './width';

/** The line set a box or table is drawn in. `markdown` (tables only) writes a GitHub table; `none` draws no lines. */
export type BorderStyle = 'single' | 'rounded' | 'double' | 'heavy' | 'ascii' | 'none';
export type Align = 'left' | 'center' | 'right';

interface Lines { tl: string; tr: string; bl: string; br: string; h: string; v: string; td: string; tu: string; tr_: string; tl_: string; x: string }
export const BORDERS: Record<Exclude<BorderStyle, 'none'>, Lines> = {
  single: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│', td: '┬', tu: '┴', tr_: '├', tl_: '┤', x: '┼' },
  rounded: { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│', td: '┬', tu: '┴', tr_: '├', tl_: '┤', x: '┼' },
  double: { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║', td: '╦', tu: '╩', tr_: '╠', tl_: '╣', x: '╬' },
  heavy: { tl: '┏', tr: '┓', bl: '┗', br: '┛', h: '━', v: '┃', td: '┳', tu: '┻', tr_: '┣', tl_: '┫', x: '╋' },
  ascii: { tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|', td: '+', tu: '+', tr_: '+', tl_: '+', x: '+' },
};

export interface BoxOptions {
  /** Default `rounded`. */
  border?: BorderStyle;
  /** Spaces inside the border: one number for both, or `[vertical, horizontal]`. Default `[0, 1]`. */
  padding?: number | [number, number];
  /** A title set into the top border. */
  title?: string;
  /** Where the title sits. Default `left`. */
  titleAlign?: Align;
  /** How the lines inside line up. Default `left`. */
  align?: Align;
  /** Columns inside the border: text is wrapped to it. Default: the widest line. */
  width?: number;
}

/** Text in a box whose edges line up whatever it holds: CJK, emoji and accents are measured by the columns they take. */
export function box(content: string | readonly string[], options: BoxOptions = {}): string {
  const border = options.border ?? 'rounded';
  const [py, px] = typeof options.padding === 'number' ? [options.padding, options.padding] : options.padding ?? [0, 1];
  const raw = (Array.isArray(content) ? content.join('\n') : String(content)).replace(/\t/g, '  ');
  const titleText = options.title ? ` ${options.title} ` : '';
  let lines = options.width ? wrap(raw, Math.max(1, options.width)) : raw.split('\n');
  const inner = Math.max(options.width ?? 0, ...lines.map(textWidth), textWidth(titleText) - px * 2 + (border === 'none' ? 0 : 2));
  lines = [...Array(py).fill(''), ...lines, ...Array(py).fill('')];
  const span = inner + px * 2;
  const body = lines.map(line => ' '.repeat(px) + padTo(line, inner, options.align) + ' '.repeat(px));
  if (border === 'none') return [titleText.trim(), ...body].filter((line, i) => i > 0 || line).join('\n');
  const b = BORDERS[border];
  let top = b.h.repeat(span);
  if (titleText) {
    const room = span - textWidth(titleText), at = options.titleAlign === 'right' ? room - 1 : options.titleAlign === 'center' ? room >> 1 : 1;
    const start = Math.max(0, Math.min(room, at));
    top = b.h.repeat(start) + titleText + b.h.repeat(Math.max(0, room - start));
  }
  return [b.tl + top + b.tr, ...body.map(line => b.v + line + b.v), b.bl + b.h.repeat(span) + b.br].join('\n');
}

export interface TableOptions {
  /** The first row is a header, set off by a rule. Default true. */
  header?: boolean;
  /** Default `single`; `markdown` writes a GitHub table. */
  border?: BorderStyle | 'markdown';
  /** One alignment for every column, or one a column. Default: numbers right, the rest left. */
  align?: Align | readonly Align[];
  /** Spaces either side of each cell. Default 1. */
  padding?: number;
  /** Rules between body rows too. Default false. */
  rules?: boolean;
  /** A column wider than this many columns wraps. Default none. */
  maxColumnWidth?: number;
}

type Cell = string | number | boolean | null | undefined;
const numeric = (value: Cell) => typeof value === 'number' || (typeof value === 'string' && /^[-+]?[\d,]*\.?\d+%?$/.test(value.trim()));

/** Rows as a table whose columns line up whatever they hold: wide and combining characters measured by columns. */
export function table(rows: readonly (readonly Cell[])[], options: TableOptions = {}): string {
  const header = options.header ?? true, border = options.border ?? 'single', pad = Math.max(0, options.padding ?? 1);
  const count = Math.max(0, ...rows.map(row => row.length));
  if (!count) return '';
  const cells = rows.map(row => Array.from({ length: count }, (_, c) => (row[c] === null || row[c] === undefined ? '' : String(row[c])).replace(/\t/g, '  ')));
  const align = Array.from({ length: count }, (_, c): Align => {
    if (typeof options.align === 'string') return options.align;
    if (options.align?.[c]) return options.align[c];
    const body = rows.slice(header ? 1 : 0).map(row => row[c]).filter(v => v !== null && v !== undefined && v !== '');
    return body.length && body.every(numeric) ? 'right' : 'left';
  });
  const max = options.maxColumnWidth && options.maxColumnWidth > 0 ? options.maxColumnWidth : Infinity;
  // Each cell as its lines, wrapped where a column is capped.
  const split = cells.map(row => row.map(cell => (max < Infinity ? wrap(cell, max) : cell.split('\n'))));
  const widths = Array.from({ length: count }, (_, c) => Math.max(border === 'markdown' ? 3 : 1, ...split.map(row => Math.max(0, ...row[c].map(textWidth)))));
  const space = ' '.repeat(pad);
  const rowLines = (row: string[][], sep: string, edge: [string, string]) => {
    const height = Math.max(1, ...row.map(lines => lines.length));
    return Array.from({ length: height }, (_, k) => edge[0] + row.map((lines, c) => space + padTo(lines[k] ?? '', widths[c], align[c]) + space).join(sep) + edge[1]);
  };
  if (border === 'markdown') {
    const esc = (row: string[][]) => row.map(lines => [lines.join('<br>').replace(/\|/g, '\\|')]);
    const rule = '|' + widths.map((w, c) => { const dashes = '-'.repeat(w + pad * 2 - (align[c] === 'center' ? 2 : align[c] === 'right' ? 1 : 0)); return align[c] === 'center' ? `:${dashes}:` : align[c] === 'right' ? `${dashes}:` : dashes; }).join('|') + '|';
    const lines = split.map(row => rowLines(esc(row), '|', ['|', '|'])[0]);
    return (header ? [lines[0], rule, ...lines.slice(1)] : [ '|' + widths.map(w => ' '.repeat(w + pad * 2)).join('|') + '|', rule, ...lines]).join('\n');
  }
  if (border === 'none') {
    const lines = split.flatMap((row, r) => {
      const out = rowLines(row, '  ', ['', '']).map(line => line.replace(/\s+$/, ''));
      return header && r === 0 ? [...out, widths.map(w => '─'.repeat(w + pad * 2)).join('  ').replace(/\s+$/, '')] : out;
    });
    return lines.join('\n');
  }
  const b = BORDERS[border];
  const rule = (l: string, m: string, r: string) => l + widths.map(w => b.h.repeat(w + pad * 2)).join(m) + r;
  const out = [rule(b.tl, b.td, b.tr)];
  split.forEach((row, r) => {
    out.push(...rowLines(row, b.v, [b.v, b.v]));
    if (r < split.length - 1 && ((header && r === 0) || options.rules)) out.push(rule(b.tr_, b.x, b.tl_));
  });
  out.push(rule(b.bl, b.tu, b.br));
  return out.join('\n');
}

export type TreeInput = string | { name: string; children?: readonly TreeInput[] } | readonly string[] | { [name: string]: unknown };
export interface TreeOptions {
  /** `unicode` (├── └──, default) or `ascii` (|-- `--). */
  style?: 'unicode' | 'ascii';
}

interface TreeNode { name: string; children: TreeNode[] }
function fromPaths(paths: readonly string[]): TreeNode[] {
  const root: TreeNode = { name: '', children: [] };
  for (const path of paths) {
    let at = root;
    for (const part of path.split('/').filter(Boolean)) {
      let next = at.children.find(child => child.name === part);
      if (!next) at.children.push((next = { name: part, children: [] }));
      at = next;
    }
  }
  return root.children;
}
function toNodes(input: TreeInput): TreeNode[] {
  if (typeof input === 'string') return [{ name: input, children: [] }];
  if (Array.isArray(input)) return input.every(item => typeof item === 'string') ? fromPaths(input as string[]) : (input as TreeInput[]).flatMap(toNodes);
  const object = input as { name?: unknown; children?: unknown };
  if (typeof object.name === 'string' && (object.children === undefined || Array.isArray(object.children))) {
    return [{ name: object.name, children: ((object.children ?? []) as TreeInput[]).flatMap(toNodes) }];
  }
  return Object.entries(input as Record<string, unknown>).map(([name, value]) => ({
    name,
    children: value && typeof value === 'object' ? toNodes(value as TreeInput) : value === null || value === undefined || value === true ? [] : [{ name: String(value), children: [] }],
  }));
}

/**
 * A tree: `{ name, children }`, a nested object (`{ src: { 'a.ts': null } }`), or a list of paths (`['src/a.ts', 'src/b/c.ts']`).
 */
export function tree(input: TreeInput, options: TreeOptions = {}): string {
  const [branch, last, pipe, gap] = options.style === 'ascii' ? ['|-- ', '`-- ', '|   ', '    '] : ['├── ', '└── ', '│   ', '    '];
  const out: string[] = [];
  const walk = (nodes: TreeNode[], prefix: string) => nodes.forEach((node, i) => {
    const end = i === nodes.length - 1;
    out.push(prefix + (end ? last : branch) + node.name);
    walk(node.children, prefix + (end ? gap : pipe));
  });
  const nodes = toNodes(input);
  // One root is written plainly, its children under it.
  if (nodes.length === 1) { out.push(nodes[0].name); walk(nodes[0].children, ''); } else walk(nodes, '');
  return out.join('\n');
}
