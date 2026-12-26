import { statSync } from 'node:fs';
import { styleFor, type Style } from './style';

/* Shared I/O abstractions so CLI subcommands work cleanly on real stdio and in unit tests. */

export interface CliOutputStream {
  isTTY?: boolean;
  columns?: number;
  rows?: number;
  destroyed?: boolean;
  writableEnded?: boolean;
  write(chunk: string | Uint8Array): boolean;
  once?(event: string, listener: (...args: unknown[]) => void): unknown;
  off?(event: string, listener: (...args: unknown[]) => void): unknown;
}

export interface CliInputStream {
  isTTY?: boolean;
  [Symbol.asyncIterator](): AsyncIterator<Buffer | Uint8Array | string>;
}

export interface CliIo {
  stdout?: CliOutputStream;
  stderr?: CliOutputStream;
  stdin?: CliInputStream;
  cwd?: string;
}

export interface ResolvedCliIo {
  stdout: CliOutputStream;
  stderr: CliOutputStream;
  stdin: CliInputStream;
  cwd: string;
  say: Style;
  outStyle: Style;
}

export function resolveIo(io?: CliIo): ResolvedCliIo {
  const stdout = io?.stdout ?? process.stdout;
  const stderr = io?.stderr ?? process.stderr;
  const stdin = io?.stdin ?? process.stdin;
  const cwd = io?.cwd ?? process.cwd();
  return {
    stdout,
    stderr,
    stdin,
    cwd,
    say: styleFor(stderr as NodeJS.WriteStream),
    outStyle: styleFor(stdout as NodeJS.WriteStream),
  };
}

export function writeNote(io: ResolvedCliIo, text: string) {
  io.stderr.write(`${io.say.dim(text)}\n`);
}

export function writeWrote(io: ResolvedCliIo, file: string, details: string) {
  const bytes = statSync(file).size;
  const size = bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`
      : `${(bytes / 1048576).toFixed(1)} MB`;
  io.stderr.write(
    io.say.on
      ? `${io.say.bold('Wrote')} ${file}  ${io.say.dim(`${details} · ${size}`)}\n`
      : `Wrote ${file} (${details}).\n`,
  );
}

export async function readStreamBytes(stdin: CliInputStream = process.stdin): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  for await (const chunk of stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk));
  }
  return new Uint8Array(Buffer.concat(chunks));
}

export async function readStreamText(stdin: CliInputStream = process.stdin): Promise<string> {
  return Buffer.from(await readStreamBytes(stdin)).toString('utf8');
}
