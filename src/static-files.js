import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_STATIC_DIR, DOTFILE_PREFIX } from './constants.js';

// Anchored to this module, not the process cwd, so scripts behave the same from any directory.
export const STATIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', DEFAULT_STATIC_DIR);

export async function readStaticFiles(dir = STATIC_DIR) {
  const entries = await readdir(dir, { withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith(DOTFILE_PREFIX))
    .map((entry) => entry.name)
    .sort();
  const files = new Map();
  for (const name of names) files.set(name, await readFile(path.join(dir, name)));
  return files;
}

export function mergeStaticFiles(files, staticFiles) {
  const merged = new Map(files);
  for (const [name, content] of staticFiles) {
    if (merged.has(name)) throw new Error(`static file collides with a generated file: ${name}`);
    merged.set(name, content);
  }
  return merged;
}
