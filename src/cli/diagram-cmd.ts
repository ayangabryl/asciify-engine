import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { box, fixDiagram, table, tree, type Align, type BorderStyle, type TreeInput } from '../diagram';
import { CliError } from './args';
import { readStreamText, resolveIo, writeNote, writeWrote, type CliIo } from './io';

/* `asciify-engine diagram <fix|box|table|tree>`: alignment-safe Unicode/ASCII diagrams on the CLI. */

const BOX_BORDERS: readonly BorderStyle[] = ['single', 'double', 'rounded', 'heavy', 'ascii', 'none'];
const TABLE_BORDERS: readonly (BorderStyle | 'markdown')[] = ['single', 'rounded', 'double', 'heavy', 'markdown', 'ascii', 'none'];
const ALIGNS: readonly Align[] = ['left', 'center', 'right'];
const TREE_STYLES = ['unicode', 'ascii'] as const;

export const DIAGRAM_USAGE = [
  'Usage: asciify-engine diagram <fix|box|table|tree> [args] [options]',
  '',
  'Subcommands:',
  '  fix [file|-]           Line up wandering box-drawing edges (CJK/emoji safe).',
  '                         Options: --json, -o <file>',
  '  box [text|-]           Wrap text in a perfectly aligned Unicode or ASCII box.',
  '                         Options: --title <text>, --border <single|double|rounded|heavy|ascii|none>,',
  '                                  --padding <n>, --width <n>, --align <left|center|right>,',
  '                                  --title-align <left|center|right>, -o <file>',
  '  table [file|-]         Render JSON, CSV, or TSV data as an aligned table.',
  '                         Options: --border <single|rounded|double|heavy|markdown|ascii|none>,',
  '                                  --align <left|center|right>, --no-header, --padding <n>,',
  '                                  --rules, --max-col-width <n>, -o <file>',
  '  tree [dir|file|-]      Render a directory tree, JSON object, indented outline, or path list.',
  '                         Options: --style <unicode|ascii>, --depth <n>, --all, -o <file>',
  '',
  'Examples:',
  '  pbpaste | asciify-engine diagram fix --json',
  '  asciify-engine diagram box "Hello world" --title "Note" --border double',
  '  asciify-engine diagram table data.csv --border markdown',
  '  asciify-engine diagram tree ./src --depth 2 --style unicode',
  '',
].join('\n');

function needVal(args: string[], flag: string): string {
  const next = args.shift();
  if (next === undefined) throw new CliError(`${flag} needs a value.`);
  return next;
}

function needInt(args: string[], flag: string, min: number, max: number): number {
  const raw = needVal(args, flag);
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new CliError(`${flag} takes an integer from ${min} to ${max}, not "${raw}".`);
  }
  return Math.round(n);
}

/** RFC-4180-compatible CSV/TSV parser handling quoted fields, escaped quotes, and multiline values. */
export function parseDelimited(input: string, delimiter: ',' | '\t'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const text = input.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop trailing blank lines.
  while (rows.length > 0 && rows[rows.length - 1].every(c => c === '')) rows.pop();
  return rows;
}

type TableCell = string | number | boolean | null | undefined;

function formatJsonCell(value: unknown): TableCell {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  return JSON.stringify(value);
}

/** Parses JSON (array of objects, array of arrays, or single object), CSV, or TSV into table rows. */
export function parseTableInput(raw: string, fileHint?: string): TableCell[][] {
  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new CliError('Table input is empty.');

  const tryJson = trimmed.startsWith('[') || trimmed.startsWith('{') || (fileHint && extname(fileHint).toLowerCase() === '.json');
  if (tryJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      if (fileHint && extname(fileHint).toLowerCase() === '.json') {
        throw new CliError(`Invalid JSON table input: ${(err as Error).message}`);
      }
      parsed = undefined;
    }
    if (parsed !== undefined) {
      if (Array.isArray(parsed)) {
        if (parsed.length === 0) throw new CliError('JSON array is empty.');
        if (parsed.every(item => Array.isArray(item))) {
          return (parsed as unknown[][]).map(r => r.map(formatJsonCell));
        }
        if (parsed.every(item => item !== null && typeof item === 'object' && !Array.isArray(item))) {
          const keys: string[] = [];
          const seen = new Set<string>();
          for (const item of parsed as Record<string, unknown>[]) {
            for (const key of Object.keys(item)) {
              if (!seen.has(key)) { seen.add(key); keys.push(key); }
            }
          }
          if (!keys.length) throw new CliError('JSON objects have no keys.');
          return [
            keys,
            ...(parsed as Record<string, unknown>[]).map(item => keys.map(k => formatJsonCell(item[k]))),
          ];
        }
        return [['Value'], ...parsed.map(item => [formatJsonCell(item)])];
      }
      if (parsed && typeof parsed === 'object') {
        return [['Key', 'Value'], ...Object.entries(parsed as Record<string, unknown>).map(([k, v]) => [k, formatJsonCell(v)])];
      }
    }
  }

  const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? '';
  const isTsv = (fileHint && extname(fileHint).toLowerCase() === '.tsv')
    || (firstLine.includes('\t') && firstLine.split('\t').length > firstLine.split(',').length);
  const rows = parseDelimited(raw, isTsv ? '\t' : ',');
  if (!rows.length) throw new CliError('No table rows found.');
  return rows;
}

interface TreeNodeObj {
  name: string;
  children?: TreeNodeObj[];
}

const DEFAULT_IGNORED_DIRS = new Set(['.git', 'node_modules']);

function readDirTree(dirPath: string, depth: number, includeAll: boolean, label?: string): TreeNodeObj {
  const name = label ?? (basename(dirPath) || dirPath);
  if (depth <= 0) return { name };
  let entries = readdirSync(dirPath, { withFileTypes: true });
  if (!includeAll) {
    entries = entries.filter(e => !e.name.startsWith('.') && !DEFAULT_IGNORED_DIRS.has(e.name));
  }
  entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  const children: TreeNodeObj[] = [];
  for (const entry of entries) {
    const childPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      children.push(readDirTree(childPath, depth - 1, includeAll, entry.name));
    } else {
      children.push({ name: entry.name });
    }
  }
  return children.length ? { name, children } : { name };
}

function pruneTreeNode(node: TreeNodeObj, maxDepth: number): TreeNodeObj {
  if (maxDepth <= 0 || !node.children?.length) return { name: node.name };
  return {
    name: node.name,
    children: node.children.map(child => pruneTreeNode(child, maxDepth - 1)),
  };
}

function toRecordTree(nodes: readonly TreeNodeObj[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const node of nodes) {
    out[node.name] = node.children && node.children.length > 0 ? toRecordTree(node.children) : null;
  }
  return out;
}

function parseIndentedOrPaths(raw: string, maxDepth: number): TreeInput {
  const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim().length > 0);
  if (!lines.length) throw new CliError('Tree input is empty.');

  const hasIndent = lines.some(l => /^\s+/.test(l));
  if (!hasIndent) {
    const paths = lines.map(l => {
      const parts = l.trim().split('/').filter(Boolean);
      return (Number.isFinite(maxDepth) ? parts.slice(0, maxDepth + 1) : parts).join('/');
    }).filter(Boolean);
    return paths;
  }

  const roots: TreeNodeObj[] = [];
  const stack: { indent: number; node: TreeNodeObj }[] = [];
  for (const rawLine of lines) {
    const expanded = rawLine.replace(/\t/g, '  ');
    const indent = expanded.length - expanded.trimStart().length;
    const name = expanded.trim();
    const node: TreeNodeObj = { name, children: [] };
    while (stack.length && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(node);
    } else {
      const parent = stack[stack.length - 1].node;
      parent.children ??= [];
      parent.children.push(node);
    }
    stack.push({ indent, node });
  }
  const pruned = Number.isFinite(maxDepth) ? roots.map(r => pruneTreeNode(r, maxDepth)) : roots;
  return pruned.length === 1 ? pruned[0] : toRecordTree(pruned);
}

function pruneJsonTree(input: unknown, maxDepth: number): TreeInput {
  if (!Number.isFinite(maxDepth)) return input as TreeInput;
  if (typeof input === 'string') return input;
  if (Array.isArray(input)) {
    if (input.every(x => typeof x === 'string')) {
      return (input as string[]).map(p => p.split('/').filter(Boolean).slice(0, maxDepth + 1).join('/'));
    }
    return input.map(item => pruneJsonTree(item, maxDepth)) as TreeInput;
  }
  if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (typeof obj.name === 'string' && (obj.children === undefined || Array.isArray(obj.children))) {
      if (maxDepth <= 0) return { name: obj.name };
      return {
        name: obj.name,
        children: ((obj.children ?? []) as unknown[]).map(c => pruneJsonTree(c, maxDepth - 1)),
      };
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = maxDepth <= 0 ? null : (v && typeof v === 'object' ? pruneJsonTree(v, maxDepth - 1) : v);
    }
    return out;
  }
  return String(input);
}

async function emitOutput(io: ReturnType<typeof resolveIo>, output: string | null, content: string, summary: string) {
  if (output) {
    const target = resolve(io.cwd, output);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
    writeWrote(io, target, summary);
  } else {
    io.stdout.write(content);
  }
}

async function runFix(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  let input: string | null = null;
  let asJson = false;
  let output: string | null = null;

  while (args.length) {
    let a = args.shift()!;
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(a);
    if (eq) { a = eq[1]; args.unshift(eq[2]); }
    switch (a) {
      case '-h': case '--help': io.stdout.write(DIAGRAM_USAGE); return;
      case '--json': asJson = true; break;
      case '-o': case '--output': output = needVal(args, a); break;
      case '-':
        if (input) throw new CliError('Pass a single file or - to `diagram fix`.');
        input = '-';
        break;
      default:
        if (a.startsWith('-') && a.length > 1) throw new CliError(`Unknown option ${a} for diagram fix.`);
        if (input) throw new CliError(`Unexpected extra argument "${a}" for diagram fix.`);
        input = a;
    }
  }

  const target = input ?? '-';
  if (target === '-' && io.stdin.isTTY) {
    throw new CliError('diagram fix reads a diagram from a file or standard input: asciify-engine diagram fix diagram.txt, or pbpaste | asciify-engine diagram fix.');
  }
  let source: string;
  if (target === '-') {
    source = await readStreamText(io.stdin);
  } else {
    const full = resolve(io.cwd, target);
    if (!existsSync(full)) throw new CliError(`No such file: ${target}`);
    source = await readFile(full, 'utf8');
  }

  const { text, changed, boxes } = fixDiagram(source.replace(/\n$/, ''));
  if (asJson) {
    const payload = {
      fixed: text,
      changed: changed > 0,
      changes: changed,
      boxes,
    };
    await emitOutput(io, output, `${JSON.stringify(payload, null, 2)}\n`, `${changed} line${changed === 1 ? '' : 's'} lined up`);
    return;
  }

  await emitOutput(io, output, `${text}\n`, `${changed} line${changed === 1 ? '' : 's'} lined up`);
  if (!output) {
    writeNote(
      io,
      boxes
        ? `${changed} line${changed === 1 ? '' : 's'} lined up in ${boxes} box${boxes === 1 ? '' : 'es'}.`
        : 'No boxes or tables found; the text is unchanged.',
    );
  }
}

async function runBox(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  const positionals: string[] = [];
  let title: string | undefined;
  let border: BorderStyle = 'rounded';
  let padding: number | undefined;
  let width: number | undefined;
  let align: Align | undefined;
  let titleAlign: Align | undefined;
  let output: string | null = null;

  while (args.length) {
    let a = args.shift()!;
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(a);
    if (eq) { a = eq[1]; args.unshift(eq[2]); }
    switch (a) {
      case '-h': case '--help': io.stdout.write(DIAGRAM_USAGE); return;
      case '--title': title = needVal(args, a); break;
      case '--border': {
        const b = needVal(args, a).trim().toLowerCase() as BorderStyle;
        if (!BOX_BORDERS.includes(b)) throw new CliError(`--border is one of ${BOX_BORDERS.join(', ')}, not "${b}".`);
        border = b;
        break;
      }
      case '--padding': padding = needInt(args, a, 0, 20); break;
      case '-w': case '--width': width = needInt(args, a, 1, 500); break;
      case '--align': {
        const al = needVal(args, a).trim().toLowerCase() as Align;
        if (!ALIGNS.includes(al)) throw new CliError(`--align is one of ${ALIGNS.join(', ')}, not "${al}".`);
        align = al;
        break;
      }
      case '--title-align': {
        const al = needVal(args, a).trim().toLowerCase() as Align;
        if (!ALIGNS.includes(al)) throw new CliError(`--title-align is one of ${ALIGNS.join(', ')}, not "${al}".`);
        titleAlign = al;
        break;
      }
      case '-o': case '--output': output = needVal(args, a); break;
      case '-': positionals.push('-'); break;
      default:
        if (a.startsWith('-') && a.length > 1) throw new CliError(`Unknown option ${a} for diagram box.`);
        positionals.push(a);
    }
  }

  let content: string;
  if (positionals.length === 1 && positionals[0] === '-') {
    content = (await readStreamText(io.stdin)).replace(/\n$/, '');
  } else if (positionals.length === 0) {
    if (!io.stdin.isTTY) content = (await readStreamText(io.stdin)).replace(/\n$/, '');
    else throw new CliError('Usage: asciify-engine diagram box <text|-> [--title "..."] [--border rounded] [--padding N] [--width N]');
  } else {
    content = positionals.join(' ');
  }

  const rendered = box(content, {
    border,
    ...(title !== undefined ? { title } : {}),
    ...(titleAlign !== undefined ? { titleAlign } : {}),
    ...(align !== undefined ? { align } : {}),
    ...(padding !== undefined ? { padding } : {}),
    ...(width !== undefined ? { width } : {}),
  });
  await emitOutput(io, output, `${rendered}\n`, `diagram box (${border})`);
}

async function runTable(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  let input: string | null = null;
  let border: BorderStyle | 'markdown' = 'single';
  let align: Align | Align[] | undefined;
  let header = true;
  let padding: number | undefined;
  let rules = false;
  let maxColumnWidth: number | undefined;
  let output: string | null = null;

  while (args.length) {
    let a = args.shift()!;
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(a);
    if (eq) { a = eq[1]; args.unshift(eq[2]); }
    switch (a) {
      case '-h': case '--help': io.stdout.write(DIAGRAM_USAGE); return;
      case '--border': {
        const b = needVal(args, a).trim().toLowerCase() as BorderStyle | 'markdown';
        if (!TABLE_BORDERS.includes(b)) throw new CliError(`--border is one of ${TABLE_BORDERS.join(', ')}, not "${b}".`);
        border = b;
        break;
      }
      case '--align': {
        const raw = needVal(args, a).trim().toLowerCase();
        const parts = raw.split(',').map(s => s.trim()) as Align[];
        if (!parts.length || parts.some(p => !ALIGNS.includes(p))) {
          throw new CliError(`--align is ${ALIGNS.join(', ')} (or comma-separated per column), not "${raw}".`);
        }
        align = parts.length === 1 ? parts[0] : parts;
        break;
      }
      case '--no-header': header = false; break;
      case '--header': header = true; break;
      case '--padding': padding = needInt(args, a, 0, 10); break;
      case '--rules': rules = true; break;
      case '--max-col-width': maxColumnWidth = needInt(args, a, 1, 500); break;
      case '-o': case '--output': output = needVal(args, a); break;
      case '-':
        if (input) throw new CliError('Pass a single file or - to `diagram table`.');
        input = '-';
        break;
      default:
        if (a.startsWith('-') && a.length > 1) throw new CliError(`Unknown option ${a} for diagram table.`);
        if (input) throw new CliError(`Unexpected extra argument "${a}" for diagram table.`);
        input = a;
    }
  }

  const target = input ?? '-';
  if (target === '-' && io.stdin.isTTY) {
    throw new CliError('Usage: asciify-engine diagram table <file.csv|file.json|-> [--border single|rounded|markdown|ascii] [--align left|center|right]');
  }
  let raw: string;
  if (target === '-') {
    raw = await readStreamText(io.stdin);
  } else {
    const full = resolve(io.cwd, target);
    if (!existsSync(full)) throw new CliError(`No such file: ${target}`);
    raw = await readFile(full, 'utf8');
  }

  const rows = parseTableInput(raw, target === '-' ? undefined : target);
  const rendered = table(rows, {
    border,
    header,
    ...(align !== undefined ? { align } : {}),
    ...(padding !== undefined ? { padding } : {}),
    ...(rules ? { rules: true } : {}),
    ...(maxColumnWidth !== undefined ? { maxColumnWidth } : {}),
  });
  await emitOutput(io, output, `${rendered}\n`, `${rows.length} table rows (${border})`);
}

async function runTree(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  const args = [...rawArgs];
  let input: string | null = null;
  let style: 'unicode' | 'ascii' = 'unicode';
  let depth: number | null = null;
  let includeAll = false;
  let output: string | null = null;

  while (args.length) {
    let a = args.shift()!;
    const eq = /^(--[a-z0-9-]+)=(.*)$/s.exec(a);
    if (eq) { a = eq[1]; args.unshift(eq[2]); }
    switch (a) {
      case '-h': case '--help': io.stdout.write(DIAGRAM_USAGE); return;
      case '--style': {
        const s = needVal(args, a).trim().toLowerCase() as 'unicode' | 'ascii';
        if (!TREE_STYLES.includes(s)) throw new CliError(`--style is unicode or ascii, not "${s}".`);
        style = s;
        break;
      }
      case '--depth': case '-L': depth = needInt(args, a, 0, 50); break;
      case '--all': case '-a': includeAll = true; break;
      case '-o': case '--output': output = needVal(args, a); break;
      case '-':
        if (input) throw new CliError('Pass a single directory, file, or - to `diagram tree`.');
        input = '-';
        break;
      default:
        if (a.startsWith('-') && a.length > 1) throw new CliError(`Unknown option ${a} for diagram tree.`);
        if (input) throw new CliError(`Unexpected extra argument "${a}" for diagram tree.`);
        input = a;
    }
  }

  const maxDepth = depth ?? Infinity;
  let treeData: TreeInput;

  const target = input ?? (!io.stdin.isTTY ? '-' : '.');
  if (target === '-') {
    const raw = await readStreamText(io.stdin);
    const trimmed = raw.replace(/^\uFEFF/, '').trim();
    if (!trimmed) throw new CliError('Tree input is empty.');
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        treeData = pruneJsonTree(JSON.parse(trimmed), maxDepth);
      } catch {
        treeData = parseIndentedOrPaths(raw, maxDepth);
      }
    } else {
      treeData = parseIndentedOrPaths(raw, maxDepth);
    }
  } else {
    const full = resolve(io.cwd, target);
    if (!existsSync(full)) throw new CliError(`No such file or directory: ${target}`);
    const st = statSync(full);
    if (st.isDirectory()) {
      const walkDepth = depth ?? 10;
      treeData = readDirTree(full, walkDepth, includeAll);
    } else {
      const raw = await readFile(full, 'utf8');
      const trimmed = raw.replace(/^\uFEFF/, '').trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          treeData = pruneJsonTree(JSON.parse(trimmed), maxDepth);
        } catch {
          treeData = parseIndentedOrPaths(raw, maxDepth);
        }
      } else {
        treeData = parseIndentedOrPaths(raw, maxDepth);
      }
    }
  }

  const rendered = tree(treeData, { style });
  await emitOutput(io, output, `${rendered}\n`, `diagram tree (${style})`);
}

export async function runDiagramCommand(rawArgs: string[], rawIo?: CliIo): Promise<void> {
  const io = resolveIo(rawIo);
  const sub = rawArgs[0];
  if (!sub || sub === '-h' || sub === '--help') {
    io.stdout.write(DIAGRAM_USAGE);
    return;
  }
  switch (sub.toLowerCase()) {
    case 'fix': await runFix(rawArgs.slice(1), rawIo); return;
    case 'box': await runBox(rawArgs.slice(1), rawIo); return;
    case 'table': await runTable(rawArgs.slice(1), rawIo); return;
    case 'tree': await runTree(rawArgs.slice(1), rawIo); return;
    default:
      throw new CliError(`Unknown diagram subcommand "${sub}". Use fix, box, table, or tree. Run asciify-engine diagram --help.`);
  }
}
