// Bundles the engine's TypeScript sources (read-only) into tools/.build for the generator scripts.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const ENGINE = join(here, '..', '..');
export const BUILD = join(here, '.build');

/** Bundles engine/src/<name>.ts to tools/.build/<name>.mjs and imports it. */
export async function load(name) {
  mkdirSync(BUILD, { recursive: true });
  const out = join(BUILD, `${name.replace(/\//g, '-')}.mjs`);
  execFileSync(join(ENGINE, 'node_modules', '.bin', 'esbuild'), [
    join(ENGINE, 'src', `${name}.ts`), '--bundle', '--format=esm', '--platform=node', '--log-level=warning', `--outfile=${out}`,
  ], { stdio: 'inherit' });
  return import(out);
}
